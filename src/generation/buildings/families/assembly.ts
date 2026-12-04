import type { DoorFrontage } from '../frontage.ts';
import type { Form, Panel, Part, Role, Shape, Use, Vec3 } from '../types.ts';

type Face = 'front' | 'left' | 'right';
type Rect = [centre: number, bottom: number, width: number, height: number];

export function front(p: Part): number { return p.at[2] + p.size[2] / 2; }
export function top(p: Part): number { return p.at[1] + p.size[1]; }

/** A wing grows away from its shared wall. Reserve room for its exterior details. */
export function wingWidth(plotWidth: number, innerEdge: number, nominal: number, growth: number, reserve: number): number {
  const room = plotWidth / 2 - Math.abs(innerEdge) - nominal - reserve;
  return nominal + 2 * Math.floor(Math.max(0, Math.min(room, growth)) / 2);
}

/** Even spacing keeps all bay centres on whole centimetres. */
export function bays(count: number, spacing: number): number[] {
  return Array.from({ length: count }, (_, i) => i * spacing - (count - 1) * spacing / 2);
}

/** Centres on horizontal axes; vertical positions measured from the bottom. */
export class Assembly {
  readonly parts: Part[] = [];

  private add(id: string, shape: Shape, use: Use, role: Role, at: Vec3, size: Vec3, mount: Part['mount']): Part {
    const part: Part = { id, shape, use, role, at, size, mount };
    this.parts.push(part);
    return part;
  }

  ground(id: string, x: number, edge: number, w: number, h: number, d: number, role: Role = 'wall'): Part {
    return this.add(id, 'box', 'mass', role, [x, 0, edge - d / 2], [w, h, d], { face: 'ground' });
  }

  above(host: Part, id: string, shape: Shape, role: Role, size: Vec3, x = host.at[0], z = host.at[2], use: Use = 'roof'): Part {
    return this.add(id, shape, use, role, [x, top(host), z], size, { face: 'top', host: host.id });
  }

  face(host: Part, id: string, role: Role, [u, y, w, h]: Rect, d: number, face: Face = 'front', shape: Shape = 'box'): Part {
    const mount = { face, host: host.id };
    if (face === 'front') return this.add(id, shape, 'detail', role, [u, y, front(host) + d / 2], [w, h, d], mount);
    const side = face === 'right' ? 1 : -1;
    return this.add(id, shape, 'detail', role, [host.at[0] + side * (host.size[0] + d) / 2, y, u], [d, h, w], mount);
  }

  /** Four solids meet at their edges; the opening itself remains free. */
  surround(host: Part, id: string, [u, y, w, h]: Rect, role: Role, gauge: number, d: number, face: Face = 'front', sill = true): void {
    const jamb = (w + gauge) / 2;
    this.face(host, `${id}-left`, role, [u - jamb, y, gauge, h], d, face);
    this.face(host, `${id}-right`, role, [u + jamb, y, gauge, h], d, face);
    this.face(host, `${id}-head`, role, [u, y + h, w + 2 * gauge, gauge], d, face);
    if (sill) this.face(host, `${id}-sill`, role, [u, y - gauge, w + 2 * gauge, gauge], d, face);
  }

  window(host: Part, id: string, rect: Rect, style: { trim?: Role; gauge?: number; divisions?: number; face?: Face; glass?: Role } = {}): void {
    const [u, y, w, h] = rect;
    const { trim = 'trim', gauge = 10, divisions = 1, face = 'front', glass = 'glass' } = style;
    this.surround(host, id, rect, trim, gauge, 12, face);
    const mullion = 8;
    const pane = Math.floor((w - (divisions - 1) * mullion) / (2 * divisions)) * 2;
    let edge = u - (divisions * pane + (divisions - 1) * mullion) / 2;
    for (let i = 0; i < divisions; i++) {
      this.face(host, `${id}-pane-${i}`, glass, [edge + pane / 2, y, pane, h], 6, face);
      edge += pane;
      if (i + 1 < divisions) {
        this.face(host, `${id}-mullion-${i}`, trim, [edge + mullion / 2, y, mullion, h], 12, face);
        edge += mullion;
      }
    }
  }

  identity(composition: string, host: Part, door: DoorFrontage, poster: Rect, sign: Rect, casing: Role, gauge: number): Form {
    const [x, y] = door.at;
    this.surround(host, 'portal', [x, y, door.width, door.height], casing, gauge, 20, 'front', false);
    this.surround(host, 'poster-frame', poster, casing, gauge, 12);
    this.surround(host, 'title-band', sign, casing, gauge, 14);
    const panel = ([x, y, width, height]: Rect): Panel => ({ host: host.id, at: [x, y, front(host)], width, height });
    return { composition, parts: this.parts, door: { host: host.id, ...door }, poster: panel(poster), sign: panel(sign) };
  }
}
