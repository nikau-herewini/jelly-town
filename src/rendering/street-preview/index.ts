import {
  Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import type { BufferGeometry, Material, Texture } from 'three';
import type { Building, Panel } from '../../generation/buildings/types.ts';
import type { Parcel, Point, StreetPlan } from '../../generation/streets/types.ts';
import { artworkTexture, titleTexture } from '../building-preview/decals.ts';
import { makePrimitives } from '../building-preview/primitives.ts';
import { streetGround } from './ground.ts';

export type StreetEntry = { parcel: Parcel; building: Building; poster: CanvasImageSource | null };
export type Station = { eye: Point; target: Point };

const cm = 0.01;
const haze = new Color('#d8e2df');
const doorOffset = 0.5; // cm; separate the visible panel from its host face without moving the threshold.

export function createStreetPreview(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', {
    alpha: false, antialias: true, depth: true, stencil: false, preserveDrawingBuffer: true,
  });
  if (!context) throw new Error('Street preview requires WebGL 2.');
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new Scene();
  scene.background = haze;
  scene.fog = new Fog(haze, 40, 108);
  const camera = new PerspectiveCamera(52, 1, 0.16, 124);
  const display = new Group();
  display.scale.setScalar(cm);
  scene.add(display);

  const sun = new DirectionalLight('#fff3dc', 2.25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.065;
  sun.shadow.bias = -0.00014;
  sun.shadow.intensity = 0.72;
  const shadow = sun.shadow.camera;
  shadow.left = shadow.bottom = -28;
  shadow.right = shadow.top = 28;
  shadow.near = 1;
  shadow.far = 104;
  shadow.updateProjectionMatrix();
  scene.add(new HemisphereLight('#f2f8ff', '#b9b4a7', 1.55), sun, sun.target);

  const primitives = makePrimitives();
  const plane = new PlaneGeometry(1, 1);
  plane.computeBoundingBox();
  const bottom = plane.boundingBox!.getCenter(new Vector3());
  bottom.y = plane.boundingBox!.min.y;
  const materials = new Set<Material>();
  const maps = new Set<Texture>();
  const grounds = new Set<BufferGeometry>();
  const finishes = new Map<string, MeshLambertMaterial>();
  const doors: { key: string; mesh: Mesh }[] = [];
  let surfaceCount = 0;
  let disposed = false;
  let active = false;
  let lastWidth = 0;
  let lastHeight = 0;

  function solid(color: string) {
    let material = finishes.get(color);
    if (!material) {
      material = new MeshLambertMaterial({ color });
      materials.add(material);
      finishes.set(color, material);
    }
    return material;
  }

  function graphic(map: Texture) {
    const material = new MeshBasicMaterial({ map, toneMapped: false });
    maps.add(map);
    materials.add(material);
    return material;
  }

  function cinema({ parcel, building, poster }: StreetEntry) {
    const lot = new Group();
    lot.position.fromArray(parcel.origin);
    if (parcel.facing === -1) lot.rotation.y = Math.PI;
    display.add(lot);
    for (const part of building.parts) {
      const mesh = new Mesh(primitives[part.shape], solid(building.palette.colors[part.role]));
      mesh.position.fromArray(part.at);
      mesh.scale.fromArray(part.size);
      mesh.receiveShadow = true;
      mesh.castShadow = part.use !== 'detail';
      lot.add(mesh);
    }

    function panel(on: Panel, material: Material, offset: number, w = on.width, h = on.height,
        x = 0, y = (on.height - h) / 2) {
      const mesh = new Mesh(plane, material);
      mesh.position.set(on.at[0] + x, on.at[1] + y + h / 2, on.at[2] + offset);
      mesh.scale.set(w, h, 1);
      lot.add(mesh);
      return mesh;
    }

    // The closed portal fills the P02 casing. Its full-width panel reaches the real threshold.
    const { door, poster: frame, sign } = building;
    const { width: w, height: h } = door;
    const mesh = panel(door, solid('#253537'), doorOffset);
    doors.push({ key: parcel.key, mesh });
    for (const side of [-1, 1]) {
      const leaf = side * w / 4;
      panel(door, solid(building.palette.colors.door), 1.5, w * 0.46, h - 6, leaf);
      panel(door, solid('#3a5558'), 3, w * 0.36, h * 0.62, leaf, h * 0.26);
      panel(door, solid('#81938b'), 4, w * 0.36, 3, leaf, h * 0.79);
      panel(door, solid('#d4b076'), 5, w * 0.09, 4, side * w * 0.10, h * 0.40);
    }
    panel(frame, solid('#2f3838'), 2);
    const { map, sourceWidth, sourceHeight } = artworkTexture(poster);
    const aspect = sourceWidth / sourceHeight;
    const margin = Math.min(5, frame.width * 0.04, frame.height * 0.04);
    const width = Math.min(frame.width - 2 * margin, (frame.height - 2 * margin) * aspect);
    panel(frame, graphic(map), 3, width, width / aspect);
    panel(sign, graphic(titleTexture(building.title, sign.width / sign.height)), 3);
  }

  function ground(plan: StreetPlan, entries: readonly StreetEntry[], eye: Point) {
    const tiles = streetGround(plan, entries.map(entry => entry.parcel), eye);
    surfaceCount = tiles.surfaces;
    for (const [geometry, bias, order] of [[tiles.lots, 1, -1], [tiles.base, 0, 0], [tiles.ink, -2, 1]] as const) {
      if (!geometry) continue;
      grounds.add(geometry);
      const material = new MeshLambertMaterial({
        vertexColors: true, polygonOffset: bias !== 0, polygonOffsetFactor: bias, polygonOffsetUnits: bias,
      });
      materials.add(material);
      const mesh = new Mesh(geometry, material);
      mesh.renderOrder = order;
      mesh.receiveShadow = true;
      display.add(mesh);
    }
  }

  function render(force = false) {
    if (disposed || renderer.getContext().isContextLost()) return;
    const width = Math.max(1, canvas.clientWidth || canvas.width);
    const height = Math.max(1, canvas.clientHeight || canvas.height);
    if (!force && width === lastWidth && height === lastHeight) return;
    if (width !== lastWidth || height !== lastHeight) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      lastWidth = width;
      lastHeight = height;
    }
    renderer.shadowMap.enabled = active;
    renderer.render(scene, camera);
  }

  function release() {
    active = false;
    display.clear();
    doors.length = 0;
    surfaceCount = 0;
    renderer.renderLists.dispose();
    for (const geometry of grounds) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const map of maps) map.dispose();
    // Retain the CPU primitives, not their lazy GPU uploads from previous stations.
    for (const primitive of Object.values(primitives)) primitive.dispose();
    plane.dispose();
    grounds.clear();
    materials.clear();
    maps.clear();
    finishes.clear();
  }

  function show(plan: StreetPlan, entries: readonly StreetEntry[], station: Station) {
    if (disposed) throw new Error('Street preview has been disposed.');
    release();
    try {
      camera.position.fromArray(station.eye).multiplyScalar(cm);
      const target = new Vector3().fromArray(station.target).multiplyScalar(cm);
      camera.lookAt(target);
      const focus = target.sub(camera.position).clampLength(0, 20).multiplyScalar(0.55);
      sun.target.position.copy(camera.position).add(focus);
      sun.position.copy(sun.target.position).add(new Vector3(-24, 41, 27));
      ground(plan, entries, station.eye);
      for (const entry of entries) cinema(entry);
      active = true;
      renderer.shadowMap.needsUpdate = true;
      scene.updateMatrixWorld(true);
      render(true);
    } catch (error) {
      release();
      render(true);
      throw error;
    }
  }

  function anchors(): { key: string; at: Point }[] {
    return doors.map(({ key, mesh }) => ({ key, at: bottom.clone().applyMatrix4(mesh.matrixWorld).divideScalar(cm).toArray() }));
  }

  function stats() {
    const { memory, render: frame, programs } = renderer.info;
    return {
      entries: doors.length, surfaces: surfaceCount, geometries: memory.geometries, textures: memory.textures,
      programs: programs?.length ?? 0, calls: frame.calls, triangles: frame.triangles,
    };
  }

  function clear() {
    if (disposed) return;
    release();
    render(true);
  }

  function restore() {
    renderer.shadowMap.needsUpdate = active;
    render(true);
  }

  const observer = new ResizeObserver(() => render());
  observer.observe(canvas);
  canvas.addEventListener('webglcontextrestored', restore);

  function dispose() {
    if (disposed) return;
    clear();
    disposed = true;
    observer.disconnect();
    canvas.removeEventListener('webglcontextrestored', restore);
    sun.shadow.dispose();
    scene.clear();
    renderer.dispose();
  }

  return { show, clear, dispose, anchors, stats };
}
