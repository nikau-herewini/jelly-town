import type { Form, FormContext, Part } from '../types.ts';
import { Assembly, front, top, wingWidth } from './assembly.ts';

function shutterWindow(a: Assembly, host: Part, id: string, x: number, y: number, w: number, h: number): void {
  a.window(host, id, [x, y, w, h], { trim: 'wood', divisions: 2 });
  for (const side of [-1, 1]) a.face(host, `${id}-shutter-${side}`, 'accent', [x + side * (w / 2 + 26), y + 4, 30, h - 8], 16);
}

function chimney(a: Assembly, x: number, z: number, h: number): void {
  const shaft = a.ground('chimney', x, z, 88, h, 126, 'stone');
  const corbel = a.above(shaft, 'chimney-corbel', 'box', 'trim', [112, 24, 150]);
  const rim = a.above(corbel, 'chimney-pot-bed', 'box', 'stone', [76, 24, 84]);
  // The smaller chimney pot stands on the cap rather than cutting through a roof.
  a.above(rim, 'chimney-pot', 'cylinder', 'wood', [46, 48, 46]);
  for (const yy of [h - 144, h - 94, h - 44]) a.face(shaft, `brick-${yy}`, 'secondary', [x, yy, 66, 12], 8);
}

function gardenRoom(a: Assembly, id: string, x: number, edge: number, w: number, h: number, d: number): Part {
  const room = a.ground(id, x, edge, w, h, d, 'secondary');
  shutterWindow(a, room, `${id}-casement`, x, 136, Math.min(174, w - 126), 126);
  for (const side of [-1, 1]) a.face(room, `${id}-timber-${side}`, 'wood', [x + side * (w / 2 - 13), 0, 16, h - 27], 16);
  a.face(room, `${id}-lintel`, 'wood', [x, h - 27, w - 8, 18], 18);
  a.window(room, `${id}-return`, [edge - 153, 135, 164, 132], { trim: 'wood', divisions: 2, face: x < 0 ? 'left' : 'right' });
  return room;
}

export function storybookCottage(ctx: FormContext): Form {
  const a = new Assembly();
  const choice = ctx.sample('composition', 3);
  const x = [-121, 28, -139][choice];
  const span = ctx.sample('garden-room-span', 11);
  const pitch = ctx.sample('gable-steepness', 7);
  const timber = ctx.sample('timber-storey', 5);
  const rhythm = ctx.sample('casement-rhythm', 5);
  const height = [536, 506, 516][choice] + timber * 20;
  const hall = a.ground('cottage-hall', x, [-246, -220, -234][choice], choice === 0 ? 630 : 632, height, [878, 930, 904][choice]);
  const mode = ['Paired gables and side chimney', 'Hipped lodge', 'Loft and lean-to'][choice];
  const room = (id: string, side: number, nominal: number, z: number, h: number, d: number, chimneyBeside = false) => {
    const edge = x + side * hall.size[0] / 2;
    const w = wingWidth(ctx.plot.width, edge, nominal, 30 + span * 12, chimneyBeside ? 104 : 26);
    return gardenRoom(a, id, edge + side * w / 2, z - span * 6, w, h, d);
  };
  const sideChimney = (host: Part, y: number) => {
    chimney(a, host.at[0] + host.size[0] / 2 + 44, front(host) - 332, y);
  };
  if (choice === 0) {
    const eaves = a.above(hall, 'hall-eaves', 'box', 'wood', [630, 26, 938]);
    a.above(eaves, 'hall-gable', 'gable', 'roof', [630, 270 + pitch * 31, 928]);
    const annex = room('gable-annex', 1, 286, -324, 390 + span * 11, 642 + span * 10, true);
    a.above(annex, 'annex-gable', 'gable', 'roof', [annex.size[0], 212 + pitch * 21, annex.size[2] + 50]);
    sideChimney(annex, 844 + pitch * 12);
  } else if (choice === 1) {
    const eaves = a.above(hall, 'lodge-eaves', 'box', 'wood', [632, 26, 986]);
    a.above(eaves, 'lodge-hip', 'hip', 'roof', [632, 260 + pitch * 29, 986]);
    const west = room('west-kitchen', -1, 270, -381, 430 + span * 8, 708);
    a.above(west, 'kitchen-roof', 'shed', 'roof', [west.size[0], 132 + pitch * 16, 738]);
    const east = room('east-sunroom', 1, 190, -299, 347 + span * 8, 470 + span * 12);
    a.above(east, 'sunroom-hip', 'hip', 'roof', [east.size[0], 126 + pitch * 14, east.size[2] + 30], east.at[0], east.at[2] + 15);
    chimney(a, east.at[0] + 27, front(east) - east.size[2], 866 + timber * 32);
  } else {
    const deck = a.above(hall, 'low-eaves', 'box', 'roof', [632, 36, 946]);
    const loft = a.above(deck, 'upper-loft', 'box', 'secondary', [330 + timber * 26, 188 + timber * 22, 686], x - 74 + timber * 13, -630 - span * 9, 'mass');
    shutterWindow(a, loft, 'loft-front', loft.at[0], top(deck) + 46, 146 + timber * 16, 100 + timber * 12);
    a.window(loft, 'loft-corner-glazing', [front(loft) - 156, top(deck) + 54, 124, 104], { trim: 'wood', face: 'right', divisions: 2 });
    a.above(loft, 'loft-gable', 'gable', 'roof', [loft.size[0] + 28, 284 + pitch * 32, 742]);
    const dairy = room('lean-to-dairy', 1, 320, -358, 384 + span * 10, 700, true);
    a.above(dairy, 'dairy-roof', 'shed', 'roof', [dairy.size[0], 126 + pitch * 17, 746]);
    sideChimney(dairy, 820 + pitch * 12);
  }

  const hand = choice === 1 ? -1 : 1;
  const door = x - hand * 9;
  const bx = x + hand * 194;
  shutterWindow(a, hall, 'front-casement', bx, 111, 106, 126);
  const box = a.face(hall, 'window-box', 'wood', [bx, 71, 130, 30], 46);
  for (const dx of [-40, 0, 40]) {
    a.above(box, `window-box-plant-${dx}`, 'cone', dx === 0 ? 'accent' : 'secondary', [32, 30 - Math.abs(dx) / 4, 26], bx + dx, front(box) - 15, 'detail');
  }
  a.face(hall, 'entry-porch-hood', 'roof', [door, 268, 230, 54], 128, 'front', 'gable');
  for (const s of [-1, 1]) {
    a.face(hall, `principal-timber-${s}`, 'wood', [x + s * 299, 0, 22, height - 16], 20);
    a.window(hall, `high-glass-${s}`, [x + s * (118 + rhythm * 14), 454, 104 + rhythm * 14, 28 + timber * 13], { trim: 'wood', divisions: 1 + (rhythm % 3), gauge: 8 });
  }
  a.face(hall, 'under-eaves-beam', 'wood', [x, height - 14, hall.size[0] - 12, 14], 22);
  return a.identity(mode, hall, [door, 0, 168, 234], [x - hand * 201, 43, 146, 210], [x, 348, 480, 82], 'wood', 12);
}
