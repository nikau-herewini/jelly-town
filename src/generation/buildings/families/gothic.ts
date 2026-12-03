import type { Form, FormContext, Part } from '../types.ts';
import { Assembly, front, top, wingWidth } from './assembly.ts';

function lancet(a: Assembly, wall: Part, id: string, x: number, y: number, w: number, h: number): void {
  const head = Math.floor(h / 3);
  a.face(wall, `${id}-glazing`, 'glass', [x, y, w, h - head], 8);
  a.face(wall, `${id}-arch`, 'glass', [x, y + h - head, w, head], 8, 'front', 'pointed');
  a.face(wall, `${id}-sill`, 'stone', [x, y - 12, w + 36, 12], 24);
  for (const s of [-1, 1]) {
    a.face(wall, `${id}-jamb-${s}`, 'stone', [x + s * (w / 2 + 6), y, 12, h - head + 14], 16);
  }
}

function chapel(a: Assembly, id: string, x: number, w: number, y: number, edge: number, d: number): Part {
  const wall = a.ground(id, x, edge, w, y, d, 'secondary');
  a.face(wall, `${id}-stringcourse`, 'stone', [x, 312, w - 14, 24], 20);
  for (const s of [-1, 1]) {
    const px = x + s * (w / 2 - 23);
    a.face(wall, `${id}-buttress-${s}`, 'stone', [px, 0, 46, 208], 64);
    a.face(wall, `${id}-shoulder-${s}`, 'stone', [px, 208, 34, 82], 36);
    a.face(wall, `${id}-upper-pier-${s}`, 'stone', [px, 353, 26, y - 397], 24);
  }
  a.window(wall, `${id}-return`, [wall.at[2], 246, d - 238, 112], { face: x < 0 ? 'left' : 'right', trim: 'stone', divisions: 3 });
  return wall;
}

function spire(a: Assembly, wall: Part, id: string, h: number): void {
  const w = wall.size[0];
  const baseY = top(wall);
  lancet(a, wall, `${id}-belfry`, wall.at[0], baseY - 218, 74, 172);
  const deck = a.above(wall, `${id}-belfry-deck`, 'box', 'stone', [w, 34, wall.size[2] + 18]);
  const lantern = a.above(deck, `${id}-lantern`, 'box', 'secondary', [w - 26, 66, w - 26], wall.at[0], front(wall) - w / 2 - 26, 'mass');
  a.above(lantern, `${id}-spire`, 'cone', 'roof', [w - 16, h, w - 16]);
}

export function gothic(ctx: FormContext): Form {
  const a = new Assembly();
  const choice = ctx.sample('composition', 3);
  const x = [-128, 0, -96][choice];
  const span = ctx.sample('chapel-span', 11);
  const pitch = ctx.sample('ridge-pitch', 7);
  const elevation = ctx.sample('nave-elevation', 5) * 20;
  const rhythm = ctx.sample('lancet-layout', 5);
  const height = [613, 594, 646][choice] + elevation;
  const hall = a.ground('nave', x, -227, 620, height, [928, 970, 876][choice]);
  const mode = ['Nave and bell tower', 'Twin spires', 'Chapter hall and side chapel'][choice];
  const wing = (id: string, side: number, nominal: number, y: number, z: number, d: number, inset = 0) => {
    const edge = x + side * hall.size[0] / 2;
    const w = wingWidth(ctx.plot.width, edge, nominal, Math.max(0, 30 + span * 12 - inset), 28);
    return chapel(a, id, edge + side * w / 2, w, y, z - span * 7, d);
  };
  const towerRoof = (tower: Part, desiredRise: number) => {
    // The deck and lantern use 100 cm. Leave a little sky above the finial.
    spire(a, tower, tower.id, Math.min(desiredRise, ctx.plot.height - top(tower) - 116));
  };
  if (choice === 0) {
    a.above(hall, 'nave-pitch', 'gable', 'roof', [620, 332 + pitch * 29, 948]);
    towerRoof(wing('bell-tower', 1, 306, 942 + span * 13, -323, 694), 318 + pitch * 24);
  } else if (choice === 1) {
    a.above(hall, 'nave-pitch', 'pointed', 'roof', [610, 258 + pitch * 19, 986]);
    const west = wing('west-tower', -1, 244, 795 + (10 - span) * 13, -287, 666, 22);
    const east = wing('east-tower', 1, 244, 880 + span * 13, -263, 666);
    towerRoof(west, 318 + pitch * 23);
    towerRoof(east, 452 - pitch * 12);
  } else {
    a.above(hall, 'chapter-hip', 'hip', 'roof', [620, 237 + pitch * 24, 894]);
    const vestry = wing('vestry', -1, 138, 470 + span * 7, -387, 594, 44);
    a.above(vestry, 'vestry-roof', 'hip', 'roof', [vestry.size[0], 121 + pitch * 13, 612]);
    const side = wing('side-chapel', 1, 288, 566 + span * 12, -367, 820);
    lancet(a, side, 'chapel-glazing', side.at[0], 368, 70, top(side) - 408);
    a.above(side, 'chapel-pitch', 'pointed', 'roof', [side.size[0] - 6, 376 + pitch * 33, 842]);
  }

  const hand = choice === 2 ? -1 : 1;
  const door = x + hand * 10;
  for (const dx of [174, 248]) lancet(a, hall, `aisle-light-${dx}`, x + hand * dx, 78, 36, 151);
  const tracery = [[-190, 0, 190], [-192, -61, 61, 192], [-216, -108, 0, 108, 216], [-128, 0, 128], [-183, -77, 77, 183]][rhythm];
  for (const dx of tracery) {
    const archDrop = dx === 0 ? 0 : 15;
    lancet(a, hall, `gallery-lancet-${dx}`, x + dx, 465, dx === 0 ? 90 : 48, height - 489 - archDrop);
  }
  a.face(hall, 'entry-crown', 'stone', [door, 258, 194, 61], 28, 'front', 'pointed');
  for (const s of [-1, 1]) {
    a.face(hall, `nave-pier-${s}`, 'stone', [x + s * 298, 0, 22, 295], 50);
    for (let n = 0; n < 3; n++) {
      a.face(hall, `quoin-${s}-${n}`, 'stone', [x + s * (288 - (n % 2) * 5), 351 + 68 * n, 32 + 16 * (n % 2), 32], 18);
    }
  }
  return a.identity(mode, hall, [door, 0, 168, 242], [x - hand * 200, 40, 148, 214], [x, 345, 492, 88], 'stone', 12);
}
