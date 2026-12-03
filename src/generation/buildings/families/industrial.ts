import type { Form, FormContext, Part } from '../types.ts';
import { Assembly, bays, front, top, wingWidth } from './assembly.ts';

function masonryBay(a: Assembly, id: string, x: number, z: number, w: number, h: number, d: number): Part {
  const bay = a.ground(id, x, z, w, h, d, 'secondary');
  a.window(bay, `${id}-grid`, [x, h - 180, w - 60, 124], { trim: 'metal', divisions: 3 });
  a.face(bay, `${id}-header`, 'stone', [x, h - 42, w - 18, 16], 16);
  a.face(bay, `${id}-skirting`, 'stone', [x, 0, w - 16, 36], 18);
  a.window(bay, `${id}-long-glazing`, [z - 225, 182, 306, Math.min(174, h - 240)], { face: x > 0 ? 'right' : 'left', trim: 'metal', divisions: 4 });
  return bay;
}

export function industrial(ctx: FormContext): Form {
  const a = new Assembly();
  const choice = ctx.sample('composition', 3);
  const x = [-110, 0, -130][choice];
  const yard = ctx.sample('works-yard-depth', 11);
  const pitch = ctx.sample('truss-profile', 7);
  const storey = ctx.sample('clerestory-rise', 5) * 22;
  const rhythm = 3 + ctx.sample('window-grid-bays', 5);
  const height = [630, 574, 618][choice] + storey;
  const depth = [1006, 1014, 1000][choice];
  const hall = a.ground('production-hall', x, -250, [648, 684, 640][choice], height, depth);
  const mode = ['Barrel works and brick stack', 'Three sawtooth bays', 'Powerhouse and boiler room'][choice];
  const wing = (id: string, side: number, nominal: number, z: number, h: number, d: number, reserve: number) => {
    const edge = x + side * hall.size[0] / 2;
    const w = wingWidth(ctx.plot.width, edge, nominal, 36 + yard * 14, reserve);
    return masonryBay(a, id, edge + side * w / 2, z - yard * 7, w, h, d);
  };
  if (choice === 0) {
    const course = a.above(hall, 'vault-spring', 'box', 'metal', [648, 26, 1052]);
    a.above(course, 'barrel-vault', 'barrel', 'roof', [648, 212 + pitch * 30, 1052]);
    const annex = wing('dispatch-annex', 1, 298, -364, 410 + yard * 14, 678 + yard * 10, 90);
    a.above(annex, 'dispatch-shed', 'shed', 'roof', [annex.size[0], 130 + pitch * 18, annex.size[2] + 46]);
    const stackX = annex.at[0] + annex.size[0] / 2 + 38;
    const stack = a.ground('brick-stack', stackX, front(annex) - 398, 76, 1018 + yard * 17, 116, 'stone');
    const head = a.above(stack, 'stack-corbel', 'box', 'trim', [96, 34, 142]);
    a.above(head, 'flue', 'cylinder', 'metal', [64, 64, 64]);
    for (const dy of [54, 108, 162]) a.face(stack, `stack-course-${dy}`, 'secondary', [stackX, top(stack) - dy, 72, 15], 12);
  } else if (choice === 1) {
    let edge = x - hall.size[0] / 2;
    const bayWidths = [202 + pitch * 8, 274 - pitch * 12, 208 + pitch * 4];
    for (const [i, span] of bayWidths.entries()) {
      const cx = edge + span / 2;
      const clerestory = 86 + ((pitch + i) % 3) * 16;
      const plinth = a.above(hall, `bay-${i}-clerestory`, 'box', 'secondary', [span, clerestory, depth], cx, hall.at[2], 'mass');
      a.window(plinth, `bay-${i}-lights`, [cx, height + 20, span - 54, clerestory - 40], { trim: 'metal', divisions: span >= 232 ? 5 : 3 });
      a.above(plinth, `bay-${i}-sawtooth`, 'shed', 'roof', [span, (i === 1 ? 228 : 176) + pitch * 22, depth + 44]);
      edge += span;
    }
    const west = wing('stair-block', -1, 206, -339, 694 + yard * 12, 750, 26);
    const westCap = a.above(west, 'stair-block-cap', 'box', 'trim', [west.size[0], 28, 780]);
    a.above(westCap, 'stair-block-monitor', 'box', 'roof', [west.size[0] - 56, 74 + pitch * 8, 364]);
    const east = wing('loading-office', 1, 212, -425, 398 + yard * 10, 650, 26);
    a.above(east, 'loading-office-cap', 'box', 'roof', [east.size[0], 42, 682]);
  } else {
    const gasket = a.above(hall, 'powerhouse-beam', 'box', 'metal', [640, 26, 1034]);
    a.above(gasket, 'powerhouse-gable', 'gable', 'roof', [640, 194 + pitch * 25, 1050]);
    const boiler = wing('boiler-room', 1, 324, -340, 762 + yard * 15, 800 + yard * 8, 62);
    const deck = a.above(boiler, 'boiler-parapet', 'box', 'trim', [boiler.size[0], 30, boiler.size[2] + 20]);
    for (const i of [0, 1]) {
      const housing = a.above(deck, `flue-housing-${i}`, 'box', 'secondary', [120, 48, 132], boiler.at[0] - 16 + i * (22 + yard * 7), front(boiler) - 211 - 262 * i, 'mass');
      const flueRise = i === 0 ? 254 + pitch * 29 : 182 + pitch * 12;
      const diameter = 82 + pitch * 4;
      a.above(housing, `exhaust-${i}`, 'cylinder', 'metal', [diameter, flueRise, diameter]);
    }
    for (const yy of [438, 492, 546]) a.face(boiler, `boiler-side-duct-${yy}`, 'metal', [front(boiler) - 349, yy, 398, 18], 48, 'right');
  }

  const hand = choice === 2 ? -1 : 1;
  const door = x + hand * 7;
  const service = x + hand * 212;
  a.window(hall, 'ticket-office', [service, 112, 126, 132], { divisions: 3, trim: 'metal' });
  a.face(hall, 'ticket-apron', 'metal', [service, 36, 140, 56], 22);
  a.face(hall, 'entry-bulkhead', 'metal', [x, 272, hall.size[0] - 62, 32], 110);
  a.face(hall, 'concrete-lintel', 'stone', [x, 435, hall.size[0] - 64, 22], 16);
  const interval = 2 * Math.floor(266 / rhythm);
  for (const [i, offset] of bays(rhythm, interval).entries()) {
    a.window(hall, `industrial-grid-${i}`, [x + offset, 482, interval - 30, height - 510], { trim: 'metal', divisions: interval >= 125 ? 4 : 2 });
  }
  for (const side of [-1, 1]) {
    const edge = x + side * (hall.size[0] / 2 - 18);
    a.face(hall, `steel-column-${side}`, 'metal', [edge, 0, 24, height - 15], 24);
    for (const yy of [310, 407, height - 52]) a.face(hall, `rivet-plate-${side}-${yy}`, 'trim', [edge - side * 22, yy, 16, 20], 10);
  }
  if (choice === 0) a.window(hall, 'hall-corner-glass', [-296, 455, 68, 120], { face: 'right', trim: 'metal', divisions: 2 });
  return a.identity(mode, hall, [door, 0, 174, 240], [x - hand * 202, 40, 150, 204], [x, 324, 470, 84], 'metal', 12);
}
