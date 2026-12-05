import { Group, type BufferGeometry, type InstancedMesh, type Material, type Texture } from 'three';
import { LIMITS, type Residency } from './contracts.ts';

const zero = (): Residency => ({
  regions: 0, entries: 0, activeJobs: 0, pending: 0, bitmaps: 0, maps: 0,
  geometries: 0, materials: 0, proxies: 0, textureBytes: 0,
});
const fields = Object.keys(LIMITS) as (keyof Residency)[];

export class Meter {
  readonly resident = zero();
  readonly peak = zero();

  // Record the entire allocation before checking caps, including failed mounts.
  change(delta: Partial<Residency>, allocation?: string) {
    for (const field of fields) {
      const amount = delta[field];
      if (!amount) continue;
      const count = this.resident[field] += amount;
      this.peak[field] = Math.max(this.peak[field], count);
    }
    if (!allocation) return;
    for (const field of fields) {
      const count = this.resident[field];
      if (count > LIMITS[field]) throw new Error(`P04 ${allocation}: ${field} ${count} exceeds ${LIMITS[field]}`);
    }
  }
}

export const rgba = (width: number, height: number) => 4 * width * height;

// Count the RGBA canvas, the RGBA texture, and every allocated mip as RGBA
// even if the texture has not yet been drawn. The caller also charges the GL
// canvas color buffer and transient full-size decoded bitmaps. This estimate
// excludes depth, swapchain, compressed blobs, driver/decode scratch and copies.
function mapBytes(map: Texture) {
  let { width, height } = map.image as HTMLCanvasElement;
  let bytes = 2 * rgba(width, height);
  if (map.generateMipmaps) while (width > 1 || height > 1) {
    width = Math.max(1, Math.floor(width / 2));
    height = Math.max(1, Math.floor(height / 2));
    bytes += rgba(width, height);
  }
  return bytes;
}

export class WindowOwners {
  readonly group = new Group();
  readonly abort = new AbortController();
  readonly batches: InstancedMesh[] = [];
  private readonly geometries = new Set<BufferGeometry>();
  private readonly materials = new Set<Material>();
  private readonly maps = new Map<Texture, number>();
  private regions = 0;
  private entries = 0;
  private proxies = 0;

  constructor(private readonly meter: Meter, private readonly key: string) {}

  plan(regions: number, entries: number) {
    this.regions = regions;
    this.entries = entries;
    this.meter.change({ regions, entries }, this.key);
  }

  collision(proxies: number) {
    this.proxies = proxies;
    this.meter.change({ proxies }, this.key);
  }

  geometry(...items: (BufferGeometry | null)[]) {
    let geometries = 0;
    for (const item of items) if (item && !this.geometries.has(item)) {
      this.geometries.add(item);
      geometries++;
    }
    this.meter.change({ geometries }, this.key);
  }

  material<M extends Material>(material: M) {
    this.materials.add(material);
    this.meter.change({ materials: 1 }, this.key);
    return material;
  }

  map<T extends Texture>(map: T, itemId: string, onUpload: () => void) {
    const bytes = mapBytes(map);
    this.maps.set(map, bytes);
    map.onUpdate = onUpload;
    this.meter.change({ maps: 1, textureBytes: bytes }, `${this.key}/${itemId}`);
    return map;
  }

  release() {
    this.group.removeFromParent();
    this.group.clear();
    for (const batch of this.batches) batch.dispose();
    this.batches.length = 0;
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    let textureBytes = 0;
    for (const [map, bytes] of this.maps) {
      map.onUpdate = null;
      map.dispose();
      const canvas = map.image as HTMLCanvasElement;
      canvas.width = canvas.height = 0;
      textureBytes += bytes;
    }
    this.meter.change({
      geometries: -this.geometries.size, materials: -this.materials.size, maps: -this.maps.size,
      textureBytes: -textureBytes, regions: -this.regions, entries: -this.entries, proxies: -this.proxies,
    });
    this.geometries.clear();
    this.materials.clear();
    this.maps.clear();
    this.regions = this.entries = this.proxies = 0;
  }
}
