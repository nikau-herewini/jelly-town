import { selectFrontage } from '../frontage.ts';
import type { Form, FormContext, Part } from '../types.ts';
import { Assembly, bays, top, wingWidth } from './assembly.ts';

function crown(a: Assembly, host: Part, id: string, w: number, h: number, d: number): Part {
  const z = host.at[2] + 90;
  const plinth = a.above(host, `${id}-plinth`, 'box', 'trim', [w + 24, 24, d + 24], host.at[0], z);
  const shaft = a.above(plinth, `${id}-shaft`, 'box', 'secondary', [w, h, d], host.at[0], z, 'mass');
  for (const dx of [-w / 4, 0, w / 4]) {
    a.face(shaft, `${id}-reed-${dx}`, 'accent', [shaft.at[0] + dx, top(plinth) + 22, 20, h - 44], 12);
  }
  return a.above(shaft, `${id}-cornice`, 'box', 'trim', [w + 32, 32, d + 32]);
}

export function artDeco(ctx: FormContext): Form {
  const a = new Assembly();
  const { choice, x, door } = selectFrontage('art-deco', ctx.sample);
  const storey = [-24, 0, 34, 68, 106][ctx.sample('clerestory-rise', 5)];
  const crownOrder = ctx.sample('crown-order', 7);
  const wingOrder = ctx.sample('pavilion-order', 11);
  const rhythm = 3 + ctx.sample('clerestory-bays', 5);
  const height = [714, 598, 570][choice] + storey;
  const hall = a.ground('theatre', x, door.at[2], 632, height, 890);
  const mode = ['Crown tower', 'Cascade pavilion', 'Twin pylons'][choice];
  const tallWing = (id: string, side: number, nominal: number, y: number, z: number, d: number) => {
    const edge = x + side * hall.size[0] / 2;
    const w = wingWidth(ctx.plot.width, edge, nominal, 44 + wingOrder * 10, 28);
    const cx = edge + side * w / 2;
    const wing = a.ground(id, cx, z, w, y, d, 'secondary');
    a.face(wing, `${id}-frieze`, 'trim', [cx, y - 62, w - 24, 28], 24);
    a.window(wing, `${id}-vertical-lights`, [cx, 273, w - 82, y - 393], { trim: 'metal', divisions: w >= 312 ? 5 : 3 });
    for (const offset of [-w / 2 + 18, w / 2 - 18]) {
      a.face(wing, `${id}-pier-${offset}`, 'trim', [cx + offset, 18, 18, y - 98], 20);
    }
    a.window(wing, `${id}-side-lights`, [wing.at[2], 292, d - 234, 152], { face: cx < 0 ? 'left' : 'right', divisions: 3 });
    return wing;
  };

  if (choice === 0) {
    tallWing('ticket-annex', 1, 266, 472 + wingOrder * 12, -372 - wingOrder * 8, 744);
    const belvedere = crown(a, hall, 'central-crown', 392 + crownOrder * 12, 160 + crownOrder * 16, 522);
    const lantern = crown(a, belvedere, 'lantern', 208 + crownOrder * 8, 145 - crownOrder * 9, 234);
    a.above(lantern, 'crown-cap', 'hip', 'metal', [152, 42 + crownOrder * 5, 158]);
  } else if (choice === 1) {
    const pavilion = tallWing('east-pavilion', 1, 360, 762 + wingOrder * 15, -376 - wingOrder * 7, 796);
    const upper = crown(a, pavilion, 'pavilion-crown', 184 + crownOrder * 8, 116 + crownOrder * 20, 450);
    a.above(upper, 'pavilion-cap', 'box', 'roof', [100 + crownOrder * 12, 54, 326]);
    const deck = a.above(hall, 'auditorium-deck', 'box', 'roof', [622, 32, 902]);
    a.above(deck, 'horizontal-attic', 'box', 'secondary', [500, 68 + crownOrder * 16, 334], x - 12, -770, 'mass');
  } else {
    const deck = a.above(hall, 'theatre-deck', 'box', 'roof', [620, 42, 904]);
    const terrace = a.above(deck, 'low-centre-roof', 'box', 'roof', [310, 42, 270], x, -920);
    a.above(terrace, 'ventilator', 'box', 'metal', [204, 78, 170]);
    for (const side of [-1, 1]) {
      const id = side < 0 ? 'west-pylon' : 'east-pylon';
      const pylon = tallWing(id, side, 220, 766 + wingOrder * 12 + side * (crownOrder - 3) * 13, -274 - wingOrder * 6, 792);
      const periodRise = ctx.period === 'early' ? 40 : 0;
      const cap = crown(a, pylon, `${id}-crown`, 136 + crownOrder * 8, 84 + crownOrder * 9 + periodRise, 300);
      a.above(cap, `${id}-finial`, 'box', 'accent', [76, 68 + crownOrder * 7, 162]);
    }
  }

  const poster = x - 202;
  a.window(hall, 'vestibule-glass', [x + 222, 70, 108, 168], { divisions: 2, trim: 'metal' });
  const canopy = a.face(hall, 'marquee-canopy', 'metal', [x, 282, 580, 24], 98);
  a.face(canopy, 'marquee-light', 'light', [x, 288, 546, 10], 8);
  for (const side of [-1, 1]) {
    const cx = x + side * 299;
    a.face(hall, `fluted-jamb-${side}`, 'trim', [cx, 36, 18, height - 76], 20);
    a.face(hall, `fluted-highlight-${side}`, 'accent', [cx - side * 20, 314, 10, height - 364], 12);
  }
  // Vertical glazing breaks the broad horizontal bands below the crown.
  const interval = 2 * Math.floor(245 / rhythm);
  for (const [i, dx] of bays(rhythm, interval).entries()) {
    a.window(hall, `clerestory-${i}`, [x + dx, 451, interval - 34, height - 491], { trim: 'metal' });
  }
  if (choice === 0) a.window(hall, 'return-windows', [-294, 438, 104, 178], { face: 'right', trim: 'metal', divisions: 2 });
  return a.identity(mode, hall, door, [poster, 44, 144, 204], [x, 324, 508, 98], 'trim', 12);
}
