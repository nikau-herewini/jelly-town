import type { Form, FormContext, Part } from '../types.ts';
import { Assembly, front, top, wingWidth } from './assembly.ts';

function pod(a: Assembly, id: string, x: number, z: number, w: number, h: number, d: number): Part {
  const wall = a.ground(id, x, z, w, h, d, 'secondary');
  a.window(wall, `${id}-viewports`, [x, h - 158, w - 66, 72], { trim: 'metal', divisions: w >= 310 ? 5 : 3 });
  a.face(wall, `${id}-signal`, 'light', [x, h - 66, w - 46, 12], 10);
  a.face(wall, `${id}-apron`, 'metal', [x, 54, w - 62, 116], 24);
  return wall;
}

export function futuristic(ctx: FormContext): Form {
  const a = new Assembly();
  const choice = ctx.sample('composition', 3);
  const x = [-111, -131, 0][choice];
  const width = [674, 650, 640][choice];
  const span = ctx.sample('module-span', 11);
  const pitch = ctx.sample('canopy-profile', 7);
  const rise = ctx.sample('concourse-fascia-rise', 5) * 22;
  const ribbons = 3 + ctx.sample('glazing-ribbon-bays', 5);
  const hall = a.ground('concourse', x, [-266, -230, -216][choice], width, [530, 523, 504][choice] + rise, [968, 1006, 880][choice]);
  const mode = ['Observatory and docking pod', 'Launch ramp and command pod', 'Twin hangars'][choice];
  const wing = (id: string, side: number, z: number, nominal: number, h: number, d: number, trim = 0) => {
    const edge = x + side * width / 2;
    const w = wingWidth(ctx.plot.width, edge, nominal, 36 + span * 12 - trim, 58);
    return pod(a, id, edge + side * w / 2, z - span * 8, w, h, d);
  };

  if (choice === 0) {
    const diameter = 506 + pitch * 18;
    const curb = a.above(hall, 'observatory-curb', 'box', 'metal', [diameter, 104 + pitch * 6, diameter + 14], x, -650, 'mass');
    a.window(curb, 'dome-frieze', [x, top(hall) + 24, diameter - 118, 56 + pitch * 6], { trim: 'accent', divisions: ribbons });
    a.window(curb, 'observatory-return', [-650, top(hall) + 24, diameter - 148, 56 + pitch * 6], { trim: 'accent', divisions: ribbons, face: 'right' });
    a.above(curb, 'observation-dome', 'dome', 'roof', [diameter + 4, 280 + pitch * 26, diameter + 18]);
    const docking = wing('docking-pod', 1, -372, 304, 402 + span * 11, 822);
    a.above(docking, 'docking-barrel', 'barrel', 'metal', [docking.size[0] - 2, 134 + pitch * 10, 834]);
    a.window(docking, 'docking-return', [front(docking) - 284, 215, 434, 108], { face: 'right', trim: 'metal', divisions: ribbons });
  } else if (choice === 1) {
    const lip = a.above(hall, 'ramp-lip', 'box', 'metal', [650, 46, 1028]);
    a.above(lip, 'lift-ramp', 'shed', 'roof', [638, 312 + pitch * 42, 992], x - 3, -731);
    a.face(lip, 'ramp-indicator', 'light', [x + 172, top(hall) + 16, 244, 12], 10);
    const bridge = wing('command-pod', 1, -414, 346, 584 + span * 15, 796);
    const bridgeRoof = a.above(bridge, 'command-lip', 'box', 'trim', [bridge.size[0] - 2, 44, 806]);
    a.above(bridgeRoof, 'command-radome', 'dome', 'metal', [212 + pitch * 10, 102 + pitch * 10, 272], bridge.at[0] + 28, front(bridge) - 286);
    a.window(bridge, 'command-return', [front(bridge) - 284, 330 + span * 8, 480, 118], { face: 'right', trim: 'metal', divisions: ribbons });
    for (const yy of [128, 174, 220, 266]) {
      a.face(bridge, `side-heat-sink-${yy}`, 'metal', [front(bridge) - 425, yy, 294, 16], 42, 'right');
    }
  } else {
    const awning = a.above(hall, 'concourse-fascia', 'box', 'metal', [638, 60, 906]);
    a.face(awning, 'fascia-beacon', 'light', [0, top(hall) + 26, 484, 14], 10);
    const monitor = a.above(awning, 'clerestory-monitor', 'box', 'secondary', [502, 94 + pitch * 10, 502], 0, -804, 'mass');
    a.window(monitor, 'monitor-glass', [0, top(awning) + 22, 450, 50 + pitch * 10], { divisions: ribbons, trim: 'metal' });
    for (const side of [-1, 1]) {
      const id = side > 0 ? 'freight-hangar' : 'shuttle-hangar';
      const hangar = wing(id, side, -333, 236, side > 0 ? 580 + span * 13 : 474 + (10 - span) * 9, side > 0 ? 936 : 740, side < 0 ? 28 : 0);
      const vaultRise = side > 0 ? 204 + pitch * 17 : 170 + pitch * 12;
      a.above(hangar, `${id}-vault`, 'barrel', 'roof', [hangar.size[0], vaultRise, hangar.size[2] + 14]);
      a.window(hangar, `${id}-return`, [hangar.at[2], 224, hangar.size[2] - 192, 140], { face: side > 0 ? 'right' : 'left', trim: 'metal', divisions: ribbons });
    }
  }

  // Ribbon windows, inset light rails and a low visor over the glazing.
  const hand = choice === 1 ? -1 : 1;
  a.window(hall, 'entry-side-glazing', [x + hand * 222, 38, 130, 214], { trim: 'metal', divisions: 2 });
  a.face(hall, 'glass-visor', 'metal', [x, 276, width - 42, 38], 144);
  a.face(hall, 'light-ribbon', 'light', [x, 438, width - 96, 14], 14);
  a.face(hall, 'top-streak', 'trim', [x + hand * 130, 470 + rise, 214, 14], 14);
  if (rise > 22) a.window(hall, 'upper-ribbon', [x, 462, 420, rise - 22], { trim: 'metal', divisions: ribbons, gauge: 8 });
  for (const dx of [-1, 1]) a.face(hall, `portal-light-${dx}`, 'light', [x + dx * 119, 70, 10, 122], 16);
  if (choice === 0) a.window(hall, 'concourse-return', [front(hall) - 43, 292, 48, 144], { face: 'right', trim: 'metal' });
  return a.identity(mode, hall, [x, 0, 174, 244], [x - hand * 218, 36, 146, 218], [x, 332, 484, 86], 'metal', 10);
}
