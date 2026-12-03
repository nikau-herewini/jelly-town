import {
  Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshLambertMaterial,
  OrthographicCamera, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, SRGBColorSpace, WebGLRenderer,
} from 'three';
import type { Camera, Material, Texture } from 'three';
import type { Building, Panel, Shape, Vec3 } from '../../generation/buildings/types';
import { artworkTexture, titleTexture } from './decals';
import { inspectPrimitives, makePrimitives } from './primitives';

export type PreviewEntry = { building: Building; poster: CanvasImageSource | null };
export type PreviewMode = 'silhouette' | 'street' | 'lineup';
export type PosterFit = {
  itemId: string; width: number; height: number; frameWidth: number; frameHeight: number;
  sourceWidth: number; sourceHeight: number; placeholder: boolean;
};

// The display group converts plot-local centimetres to the renderer's metres (T06).
const cm = 0.01;
const baseAspect = 720 / 512;
// The widest supported plot is 18 m. Keep a 0.2 m gap without making a street plan.
const plotSpacing = 1820;

export function createPreview(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', {
    alpha: false, antialias: true, depth: true, stencil: false, preserveDrawingBuffer: true,
  });
  if (!context) throw new Error('Cinema preview requires WebGL 2.');
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const primitives = makePrimitives();
  const plane = new PlaneGeometry(1, 1);
  const depthMaterial = new MeshDepthMaterial();
  const scene = new Scene();
  const display = new Group();
  display.scale.setScalar(cm);
  scene.add(display);

  const sky = new HemisphereLight();
  const sun = new DirectionalLight();
  sun.target.position.set(0, 0, -6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 92;
  sun.shadow.normalBias = 0.02;
  sun.shadow.bias = -0.00008;
  sun.shadow.radius = 3.5;
  scene.add(sky, sun, sun.target);

  // One viewpoint for every fixture: 1.65 m over the pavement, looking across the frontage.
  const street = new PerspectiveCamera(48, baseAspect, 0.1, 260);
  street.position.set(-8, 1.65, 18);
  street.lookAt(0, 5.1, -3.35);
  const silhouette = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  silhouette.position.set(-19.5, 17.6, 31.6);
  silhouette.lookAt(0, 7.7, -7);
  const lineup = new OrthographicCamera(-1, 1, 1, -1, 0.1, 420);
  lineup.position.set(-14, 38, 71);
  lineup.lookAt(0, 6.8, -6.5);

  const sceneMaterials = new Set<Material>();
  const textures = new Set<Texture>();
  const finishes = new Map<string, MeshLambertMaterial>();
  const neutral = new Color('#dcdcdc');
  const warm = new Color('#efe9de');
  // Draw the sky behind the study using the existing unit plane, without a texture or extra camera.
  const skyMaterial = new ShaderMaterial({
    uniforms: { horizon: { value: warm }, zenith: { value: new Color('#c7dfe7') } },
    vertexShader: `
      varying float elevation;
      void main() {
        elevation = uv.y;
        gl_Position = vec4(position.xy * 2.0, 0.999, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 horizon;
      uniform vec3 zenith;
      varying float elevation;
      void main() {
        gl_FragColor = vec4(mix(horizon, zenith, smoothstep(0.36, 1.0, elevation)), 1.0);
        #include <colorspace_fragment>
      }
    `,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const backdrop = new Mesh(plane, skyMaterial);
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -1;
  scene.add(backdrop);
  const artFits: { mesh: Mesh; frame: Mesh; source: Omit<PosterFit, 'width' | 'height' | 'frameWidth' | 'frameHeight'> }[] = [];
  let mode: PreviewMode = 'street';
  let active = false;
  let disposed = false;
  let lastWidth = 0;
  let lastHeight = 0;

  function finish(color: string): MeshLambertMaterial {
    const existing = finishes.get(color);
    if (existing) return existing;
    const material = new MeshLambertMaterial({ color });
    finishes.set(color, material);
    sceneMaterials.add(material);
    return material;
  }

  function shape(parent: Group, kind: Shape, at: Vec3, size: Vec3, material: Material, shadow = false) {
    const mesh = new Mesh(primitives[kind], material);
    mesh.position.fromArray(at);
    mesh.scale.fromArray(size);
    mesh.castShadow = shadow;
    if (shadow) mesh.customDepthMaterial = depthMaterial;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  function panelLayer(parent: Group, panel: Panel, material: Material, depth: number, width: number, height: number,
      x = 0, y = (panel.height - height) / 2) {
    const mesh = new Mesh(plane, material);
    mesh.position.set(panel.at[0] + x, panel.at[1] + y + height / 2, panel.at[2] + depth);
    mesh.scale.set(width, height, 1);
    parent.add(mesh);
    return mesh;
  }

  function graphic(map: Texture) {
    textures.add(map);
    const material = new MeshBasicMaterial({ map, toneMapped: false });
    sceneMaterials.add(material);
    return material;
  }

  function facade(parent: Group, { building, poster }: PreviewEntry) {
    // The descriptor supplies the exterior casings. These surfaces fill the flush panel opening only.
    const { door, poster: frame, sign } = building;
    const { width: w, height: h } = door;
    panelLayer(parent, door, finish('#273538'), 1, w, h);
    for (const side of [-1, 1]) {
      const leaf = side * w / 4;
      const metal = finish(building.palette.colors.door);
      panelLayer(parent, door, metal, 2, w * 0.46, h - 6, leaf);
      panelLayer(parent, door, finish('#385356'), 3, w * 0.37, h * 0.59, leaf, h * 0.28);
      panelLayer(parent, door, finish('#647d7b'), 4, w * 0.37, 3, leaf, h * 0.79);
      panelLayer(parent, door, finish('#d4b076'), 5, w * 0.10, 4, side * w * 0.10, h * 0.40);
      panelLayer(parent, door, finish('#9d9385'), 3, w * 0.39, 8, leaf, 7);
    }
    const backing = panelLayer(parent, frame, finish('#2f3838'), 2, frame.width, frame.height);
    const { map, sourceWidth, sourceHeight, placeholder } = artworkTexture(poster);
    const aspect = sourceWidth / sourceHeight;
    const margin = Math.min(5, frame.width * 0.04, frame.height * 0.04);
    const artWidth = Math.min(frame.width - 2 * margin, (frame.height - 2 * margin) * aspect);
    const mesh = panelLayer(parent, frame, graphic(map), 3, artWidth, artWidth / aspect);
    artFits.push({ mesh, frame: backing, source: { itemId: building.identity[1], sourceWidth, sourceHeight, placeholder } });
    panelLayer(parent, sign, graphic(titleTexture(building.title, sign.width / sign.height)), 3, sign.width, sign.height);
  }

  function cinema(entry: PreviewEntry, offset: number) {
    const lot = new Group();
    lot.position.x = offset;
    display.add(lot);
    const { building } = entry;
    const massing = mode === 'silhouette';
    const masses = new Set(massing ? building.silhouette : []);
    for (const part of building.parts) {
      if (massing && (part.use === 'detail' || !masses.has(part.id))) continue;
      const material = massing ? finish('#858585') : finish(building.palette.colors[part.role]);
      shape(lot, part.shape, part.at, part.size, material, true);
    }
    if (!massing) facade(lot, entry);
  }

  function ground(visible: number) {
    const box = (at: Vec3, size: Vec3, color: string, shadow = false) =>
      shape(display, 'box', at, size, finish(color), shadow);
    if (mode === 'silhouette') {
      box([0, -20, 0], [26000, 19.5, 26000], '#bdbdbd');
      return;
    }
    box([0, -40, 0], [76000, 22, 76000], '#a3aaa8');
    box([0, -18, -18000], [76000, 17.5, 36000], '#bdb9aa');
    const extent = mode === 'lineup' ? 5300 : 2200;
    box([0, -18, 202], [2 * extent, 17.5, 404], '#cdc5b5');
    box([0, -10, 398], [2 * extent, 10, 16], '#d5ccbd');
    for (let x = -extent + 40; x < extent - 40; x += 182) {
      box([x, -0.5, 106], [1.5, 0.28, 211], '#a99c8b');
      box([x + 58, -0.5, 303], [1.5, 0.28, 168], '#a99c8b');
      box([x + 22, 0, 398], [2, 0.24, 16], '#aa9b88');
    }
    box([0, -0.5, 212], [extent * 2, 0.26, 1.5], '#a99c8b');
    const edge = mode === 'lineup' ? (visible - 1) * plotSpacing / 2 + 1000 : 940;
    for (const x of [-edge, edge]) {
      const bollard = '#405251';
      shape(display, 'cylinder', [x, 0, 276], [36, 8, 36], finish(bollard), true);
      shape(display, 'cylinder', [x, 8, 276], [21, 80, 21], finish(bollard), true);
      shape(display, 'cylinder', [x, 76, 276], [22, 6, 22], finish('#c9aa74'));
      shape(display, 'dome', [x, 88, 276], [21, 7, 21], finish(bollard), true);
    }
  }

  function stage() {
    const massing = mode === 'silhouette';
    sky.color.set(massing ? '#ffffff' : '#f0f6ff');
    sky.groundColor.set(massing ? '#a0a0a0' : '#b3aea7');
    sky.intensity = massing ? 1.45 : 1.5;
    sun.color.set(massing ? '#ffffff' : '#fff4df');
    sun.intensity = massing ? 2.25 : 2.6;
    if (massing) sun.position.set(-28, 35, 5.5);
    else sun.position.set(-19, 32, 21);
    scene.fog = mode === 'street' ? new Fog(warm, 34, 82) : null;
    const shadowRange = mode === 'lineup' ? 59 : 24.5;
    const camera = sun.shadow.camera;
    camera.left = camera.bottom = -shadowRange;
    camera.top = camera.right = shadowRange;
    camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = active;
  }

  function render(force = false) {
    if (disposed || renderer.getContext().isContextLost()) return;
    // P02 pins one drawing-buffer pixel per CSS content pixel, including on HiDPI displays.
    const width = Math.max(1, canvas.clientWidth || canvas.width);
    const height = Math.max(1, canvas.clientHeight || canvas.height);
    if (!force && width === lastWidth && height === lastHeight) return;
    renderer.setSize(width, height, false);
    lastWidth = width;
    lastHeight = height;
    const frameHeight = Math.max(1, Math.min(height, Math.floor(width / baseAspect)));
    const bottom = Math.floor((height - frameHeight) / 2);
    const aspect = width / frameHeight;
    let camera: Camera;
    if (mode === 'street') {
      street.aspect = aspect;
      street.updateProjectionMatrix();
      camera = street;
    } else {
      const ortho = mode === 'lineup' ? lineup : silhouette;
      const halfHeight = mode === 'lineup' ? 34.5 : 11.2;
      ortho.left = -halfHeight * aspect;
      ortho.right = halfHeight * aspect;
      ortho.top = halfHeight;
      ortho.bottom = -halfHeight;
      ortho.updateProjectionMatrix();
      camera = ortho;
    }
    const background = mode === 'silhouette' ? neutral : warm;
    scene.background = background;
    backdrop.visible = active && mode === 'street';
    renderer.setClearColor(background);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
    renderer.clear();
    renderer.setViewport(0, bottom, width, frameHeight);
    renderer.setScissor(0, bottom, width, frameHeight);
    renderer.setScissorTest(true);
    renderer.shadowMap.enabled = active;
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
  }

  function releaseScene() {
    active = false;
    display.clear();
    artFits.length = 0;
    renderer.renderLists.dispose();
    for (const material of sceneMaterials) material.dispose();
    for (const map of textures) map.dispose();
    sceneMaterials.clear();
    textures.clear();
    finishes.clear();
  }

  function show(entries: PreviewEntry[], nextMode: PreviewMode) {
    if (disposed) throw new Error('Cinema preview has been disposed.');
    releaseScene();
    mode = nextMode;
    const visible = entries.slice(0, mode === 'lineup' ? 5 : 1);
    active = visible.length !== 0;
    try {
      if (active) {
        ground(visible.length);
        visible.forEach((entry, i) => cinema(entry, (i - (visible.length - 1) / 2) * plotSpacing));
      }
      stage();
      render(true);
    } catch (error) {
      releaseScene();
      throw error;
    }
  }

  function stats() {
    const { memory, render: frame, programs } = renderer.info;
    return {
      geometries: memory.geometries, textures: memory.textures, programs: programs?.length ?? 0,
      calls: frame.calls, triangles: frame.triangles,
    };
  }

  function posterFit(): PosterFit[] {
    // Mesh-local panel scales are centimetres; the display group's scale is not part of this report.
    return artFits.map(({ mesh, frame, source }) => ({
      ...source, width: mesh.scale.x, height: mesh.scale.y, frameWidth: frame.scale.x, frameHeight: frame.scale.y,
    }));
  }

  function clear() {
    if (disposed) return;
    releaseScene();
    render(true);
  }

  function restore() {
    stage();
    render(true);
  }

  const observer = new ResizeObserver(() => render());
  observer.observe(canvas);
  canvas.addEventListener('webglcontextrestored', restore);

  function dispose() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    canvas.removeEventListener('webglcontextrestored', restore);
    releaseScene();
    Object.values(primitives).forEach(primitive => primitive.dispose());
    plane.dispose();
    skyMaterial.dispose();
    depthMaterial.dispose();
    sun.shadow.dispose();
    scene.clear();
    renderer.info.reset();
    renderer.dispose();
  }

  return { show, stats, clear, dispose, posterFit, inspectGeometry: () => inspectPrimitives(primitives) };
}
