import {
  Color, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry,
  type BufferGeometry, type Texture,
} from 'three';
import type { Panel, Shape, Vec3 } from '../../src/generation/buildings/types.ts';
import type { Parcel, Point, StreetPlan } from '../../src/generation/streets/types.ts';
import type { WalkEntry } from '../../src/interaction/types.ts';
import { makePrimitives } from '../../src/rendering/building-preview/primitives.ts';
import { streetGround } from '../../src/rendering/street-preview/ground.ts';
import type { WindowOwners } from './render-owners.ts';

export const CM = 0.01;
const shifted = ([x, y, z]: Point, [ox, oy, oz]: Point): Point => [x - ox, y - oy, z - oz];

function indexGround(geometry: BufferGeometry) {
  if (geometry.index) return;
  // Match complete vertices, so material borders, normals and coplanar ink are unchanged.
  const names = ['position', 'normal', 'color'] as const;
  const attributes = names.map(name => geometry.getAttribute(name));
  const values: number[][] = names.map(() => []);
  const vertices = new Map<string, number>();
  const index: number[] = [];
  const tuple = new Array<number>(9);
  for (let i = 0; i < attributes[0].count; i++) {
    for (let a = 0; a < attributes.length; a++) {
      const attribute = attributes[a];
      tuple[3 * a] = attribute.getX(i);
      tuple[3 * a + 1] = attribute.getY(i);
      tuple[3 * a + 2] = attribute.getZ(i);
    }
    const key = tuple.join(',');
    let at = vertices.get(key);
    if (at === undefined) {
      at = vertices.size;
      vertices.set(key, at);
      for (let a = 0; a < attributes.length; a++) values[a].push(tuple[3 * a], tuple[3 * a + 1], tuple[3 * a + 2]);
    }
    index.push(at);
  }
  for (let a = 0; a < names.length; a++) geometry.setAttribute(names[a], new Float32BufferAttribute(values[a], 3));
  geometry.setIndex(index);
}

export function groundDetail(owner: WindowOwners, plan: StreetPlan, eye: Point) {
  // Rebase only the local plan before Float32 vertex creation. Long-street
  // coordinates otherwise lose precision in flush panels and surface ink.
  const [x, , z] = eye;
  const local: StreetPlan = {
    ...plan,
    parcels: plan.parcels.map(p => ({
      ...p, origin: shifted(p.origin, eye),
      bounds: [p.bounds[0] - x, p.bounds[1] - z, p.bounds[2] - x, p.bounds[3] - z],
    })),
    nodes: plan.nodes.map(n => ({ ...n, at: shifted(n.at, eye) })),
    surfaces: plan.surfaces.map(s => ({
      ...s, corners: [shifted(s.corners[0], eye), shifted(s.corners[1], eye), shifted(s.corners[2], eye), shifted(s.corners[3], eye)],
    })),
  };
  const { lots, base, ink } = streetGround(local, local.parcels, [0, 0, 0]);
  owner.geometry(lots, base, ink);
  for (const [geometry, bias, order] of [[lots, 1, -1], [base, 0, 0], [ink, -2, 1]] as const) {
    if (!geometry) continue;
    indexGround(geometry);
    const material = owner.material(new MeshLambertMaterial({
      vertexColors: true, polygonOffset: bias !== 0, polygonOffsetFactor: bias, polygonOffsetUnits: bias,
    }));
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = order;
    owner.group.add(mesh);
  }
}

type Instance = { parcel: Parcel; at: Vec3; size: Vec3; color: string };
function panelAt(panel: Panel, depth: number, h: number, x = 0, y = (panel.height - h) / 2): Vec3 {
  return [panel.at[0] + x, panel.at[1] + y + h / 2, panel.at[2] + depth];
}

export function buildingDetail(owner: WindowOwners, entries: readonly WalkEntry[], eye: Point) {
  const primitives = makePrimitives();
  const plane = new PlaneGeometry(1, 1);
  owner.geometry(...Object.values(primitives), plane);
  const parts = new Map<Shape | 'plane', Instance[]>();
  const append = (shape: Shape | 'plane', instance: Instance) => {
    const batch = parts.get(shape);
    if (batch) batch.push(instance);
    else parts.set(shape, [instance]);
  };
  for (const { parcel, building } of entries) {
    for (const part of building.parts) append(part.shape, { ...part, parcel, color: building.palette.colors[part.role] });
    const { door, poster } = building;
    const { width: w, height: h } = door;
    const panel = (p: Panel, color: string, depth: number, width = p.width, height = p.height, x = 0, y?: number) => {
      append('plane', { parcel, at: panelAt(p, depth, height, x, y), size: [width, height, 1], color });
    };
    panel(door, '#253537', 0.5);
    for (const side of [-1, 1]) {
      const leaf = side * w / 4;
      panel(door, building.palette.colors.door, 1.5, w * 0.46, h - 6, leaf);
      panel(door, '#3a5558', 3, w * 0.36, h * 0.62, leaf, h * 0.26);
      panel(door, '#81938b', 4, w * 0.36, 3, leaf, h * 0.79);
      panel(door, '#d4b076', 5, w * 0.09, 4, side * w * 0.10, h * 0.40);
    }
    panel(poster, '#2f3838', 2);
  }

  const material = parts.size ? owner.material(new MeshLambertMaterial()) : null;
  const matrix = new Matrix4(), tint = new Color();
  for (const [shape, batch] of parts) {
    const mesh = new InstancedMesh(shape === 'plane' ? plane : primitives[shape], material!, batch.length);
    owner.batches.push(mesh);
    for (const [i, { parcel: { origin, facing }, at: [x, y, z], size: [w, h, d], color }] of batch.entries()) {
      // A half-turn changes both X and Z signs, not just the frontage normal.
      const [ox, oy, oz] = shifted(origin, eye);
      matrix.makeScale(w * facing, h, d * facing).setPosition(ox + x * facing, oy + y, oz + z * facing);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint.set(color));
    }
    mesh.computeBoundingSphere();
    owner.group.add(mesh);
  }

  return (parcel: Parcel, panel: Panel, map: Texture, onDraw?: () => void, posterAspect?: number) => {
    const material = owner.material(new MeshBasicMaterial({ map, toneMapped: false }));
    const mesh = new Mesh(plane, material);
    const margin = Math.min(5, panel.width * 0.04, panel.height * 0.04);
    const w = posterAspect ? Math.min(panel.width - 2 * margin, (panel.height - 2 * margin) * posterAspect) : panel.width;
    const h = posterAspect ? w / posterAspect : panel.height;
    const [x, y, z] = panelAt(panel, 3, h);
    const { origin, facing } = parcel;
    const [ox, oy, oz] = shifted(origin, eye);
    mesh.position.set(ox + x * facing, oy + y, oz + z * facing);
    if (facing === -1) mesh.rotation.y = Math.PI;
    mesh.scale.set(w, h, 1);
    if (onDraw) mesh.onAfterRender = (_renderer, _scene, camera) => {
      // Three has submitted this frustum-visible mesh. Do not count the back face.
      // This measures draw submissions, not pixel coverage after depth testing.
      if ((camera.position.z - mesh.position.z * CM) * facing > 0) onDraw();
    };
    owner.group.add(mesh);
  };
}
