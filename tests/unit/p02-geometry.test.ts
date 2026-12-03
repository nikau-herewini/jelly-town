import { describe, expect, it } from 'vitest';
import { inspectBuilding } from '../../apps/workshop/geometry.ts';
import type { Building, Part } from '../../src/generation/buildings/types.ts';

// Drawn independently of the composers. +Z points to pavement at Z=0;
// the hall front is -300, its left edge is -325 and the roof starts at Y=500.
function building(): Building {
  return {
    schema: 'oracle-test', rules: { building: 'test', palette: 'test' },
    identity: ['test-studio', 'cinema-a'], family: 'gothic', title: 'Test Cinema',
    plot: { width: 1200, height: 1500, depth: 1400 }, composition: 'test',
    palette: { source: 'family', swatch: 'test', dc: null, colors: {
      wall: '#000000', secondary: '#000000', roof: '#000000', trim: '#000000',
      accent: '#000000', glass: '#000000', wood: '#000000', metal: '#000000',
      door: '#000000', light: '#000000', stone: '#000000', ink: '#000000',
    } },
    art: { tag: 'cover', width: 1920, height: 1080 }, diagnostics: [],
    parts: [
      { id: 'hall', shape: 'box', use: 'mass', role: 'wall', at: [0, 0, -700], size: [650, 500, 800], mount: { face: 'ground' } },
      { id: 'roof', shape: 'gable', use: 'roof', role: 'roof', at: [0, 500, -700], size: [700, 200, 820], mount: { face: 'top', host: 'hall' } },
      { id: 'awning', shape: 'box', use: 'detail', role: 'trim', at: [0, 273, -250], size: [560, 22, 100], mount: { face: 'front', host: 'hall' } },
      { id: 'left-window', shape: 'box', use: 'detail', role: 'glass', at: [-340, 150, -700], size: [30, 125, 160], mount: { face: 'left', host: 'hall' } },
      { id: 'right-window', shape: 'box', use: 'detail', role: 'glass', at: [340, 150, -700], size: [30, 125, 160], mount: { face: 'right', host: 'hall' } },
    ],
    door: { host: 'hall', at: [-108, 0, -300], width: 164, height: 232 },
    poster: { host: 'hall', at: [130, 42, -300], width: 140, height: 208 },
    sign: { host: 'hall', at: [0, 322, -300], width: 408, height: 90 },
    clearance: { x: -108, z0: -300, z1: 0, width: 136, height: 211 },
    colliders: ['hall'], silhouette: ['hall', 'roof'],
  };
}

function verifyError(change: (b: Building) => void, pattern: RegExp) {
  const b = building();
  change(b);
  const { errors } = inspectBuilding(b);
  expect(errors.length).toBeGreaterThan(0);
  expect(errors.every(error => error.includes('fixture ["test-studio","cinema-a"]'))).toBe(true);
  expect(errors.join('\n')).toMatch(pattern);
}

function obstacle(id: string, x: number, z: number): Part {
  return { id, shape: 'box', use: 'detail', role: 'stone', at: [x, 0, z], size: [10, 30, 10], mount: { face: 'ground' } };
}

describe('P02 structural oracle', () => {
  it('counts genuine top, front and side support, not mere flush neighbours or overlap', () => {
    const b = building();
    expect(inspectBuilding(b)).toEqual({ errors: [], intendedContacts: 4 });
    b.parts.push(obstacle('paving-edge', 80, -295));
    expect(inspectBuilding(b)).toEqual({ errors: [], intendedContacts: 4 });
  });

  it('finds a detached roof and independently catches an unsupported bearing extent', () => {
    verifyError(b => { b.parts[1].at[1]++; }, /part "roof" -> "hall": top contact needs bottom Y 500 cm, measured 501 cm/);
    verifyError(b => { b.parts[1].at[0] = 200; }, /part "roof".*insufficient top bearing on X/);
    verifyError(b => { b.parts[1].mount = { face: 'ground' }; }, /part "roof".*requires a top support socket/);
  });

  it('requires round bases to bear on real horizontal faces, not a ridge or tangent', () => {
    verifyError(b => {
      b.parts.push({ id: 'cap', shape: 'cylinder', role: 'metal', use: 'detail', at: [0, 700, -700], size: [100, 100, 100], mount: { face: 'top', host: 'roof' } });
    }, /part "cap".*top needs a rectangular host face, not gable/);
    verifyError(b => { b.parts[3].shape = 'cylinder'; }, /part "left-window".*no supported flat mating face/);
  });

  it('detects unsupported, detached, missing and cyclic mounts', () => {
    verifyError(b => { b.parts[2].at[2]++; }, /part "awning".*front contact/);
    verifyError(b => { b.parts[3].at[0]--; }, /part "left-window".*left contact/);
    verifyError(b => { b.parts[4].at[1] = 450; }, /part "right-window".*insufficient right bearing/);
    verifyError(b => { b.parts[2].mount = { face: 'front', host: 'ghost' }; }, /part "awning".*missing or invalid host "ghost"/);
    verifyError(b => { b.parts[0].mount = { face: 'top', host: 'awning' }; }, /mount cycle: .*"hall" -> "awning" -> "hall"/);
    verifyError(b => { b.parts[0].at[1]++; }, /part "hall".*ground needs bottom Y 0/);
  });

  it('does not count contacts above a detached support', () => {
    const b = building();
    b.parts[0].at[1]++;
    b.parts[1].at[1]++;
    expect(inspectBuilding(b).intendedContacts).toBe(0);
  });

  it('does not excuse penetration on nominal attachments or between siblings', () => {
    verifyError(b => { b.parts[1].at[1]--; }, /parts "hall" and "roof": prohibited solid intersection/);
    verifyError(b => { b.parts.push({ ...b.parts[2], id: 'second-awning', at: [40, 280, -250] }); }, /parts "awning" and "second-awning": prohibited solid intersection/);
  });

  it('distinguishes an empty gable corner from a real roof intersection', () => {
    const b = building();
    const tower: Part = { id: 'tower', shape: 'box', role: 'wall', use: 'mass', at: [410, 0, -700], size: [100, 600, 140], mount: { face: 'ground' } };
    const cap: Part = { id: 'cap', shape: 'box', role: 'trim', use: 'roof', at: [401, 600, -700], size: [132, 30, 140], mount: { face: 'top', host: 'tower' } };
    b.parts.push(tower, cap);
    b.colliders.push('tower');
    b.silhouette.push('tower', 'cap');
    expect(inspectBuilding(b)).toEqual({ errors: [], intendedContacts: 5 });
    tower.size[1] = cap.at[1] = 500;
    expect(inspectBuilding(b).errors.join('\n')).toMatch(/parts "roof" and "cap": prohibited solid intersection/);
  });

  it('measures half-centimetre footprint overruns, pavement overruns and vertical overruns', () => {
    verifyError(b => { const p = obstacle('border', 595, -100); p.size[0] = 11; b.parts.push(p); }, /part "border".*X footprint overrun: measured \[589\.5, 600\.5\]/);
    verifyError(b => { b.parts.push(obstacle('pavement', 0, -3)); }, /part "pavement".*Z footprint overrun/);
    verifyError(b => { b.parts[1].size[1] = 1001; }, /part "roof".*Y envelope overrun/);
  });

  it('rejects invalid names, dimensions, enums and unsafe or noncanonical numeric transforms', () => {
    verifyError(b => { b.parts[0].id = b.parts[1].id; }, /part "roof": duplicate part ID/);
    verifyError(b => { b.parts[2].at[2] = Number.NaN; }, /part "awning".*canonical safe-integer/);
    verifyError(b => { b.parts[2].at[2] = 0.5; }, /part "awning".*canonical safe-integer/);
    verifyError(b => { b.parts[2].at[0] = -0; }, /part "awning".*canonical safe-integer/);
    verifyError(b => { b.parts[2].size[1] = 0; }, /part "awning".*positive dimensions/);
    verifyError(b => { b.parts[2].size[0] = Number.MAX_SAFE_INTEGER; }, /part "awning".*canonical safe-integer/);
    verifyError(b => { b.parts[2].at[0] = 2 ** 52 - 1; }, /part "awning".*part edges overflow/);
    verifyError(b => { Object.assign(b.parts[2], { shape: 'torus', role: 'unknown', use: 'ghost', mount: { face: 'back' } }); },
      /unsupported shape torus[\s\S]*unsupported role unknown[\s\S]*unsupported use ghost[\s\S]*unsupported mount back/);
    verifyError(b => { b.plot.height = Infinity; }, /plot: width, depth and height/);
  });

  it('cannot pass by throwing or omitting a required identity panel', () => {
    verifyError(b => Object.defineProperty(b.parts[0], 'at', { get: () => { throw new Error('broken descriptor'); } }), /inspection exception: broken descriptor/);
    verifyError(b => { Reflect.deleteProperty(b, 'sign'); }, /sign: missing panel/);
    verifyError(b => { b.art!.height = -1; }, /art: expected null fallback or tagged artwork/);
  });

  it('places panels on a supported front face and within that face', () => {
    verifyError(b => { b.poster.host = 'roof'; }, /poster: needs a supported rectangular host/);
    verifyError(b => { b.poster.at[2]--; }, /poster: host "hall" front Z is -300 cm/);
    verifyError(b => { b.poster.at[0] = 300; }, /poster: panel overruns host "hall" face/);
    verifyError(b => { b.door.at[1]++; }, /door: entrance must start at ground/);
  });

  it('checks projected identity overlap and obstruction from actual solids', () => {
    verifyError(b => { b.sign.at[1] = 220; }, /poster\/sign: visible panels overlap/);
    verifyError(b => { b.parts[2].at[1] = 180; }, /poster: front view obscured by part "awning"/);
    // The obstruction does not need to intersect its host or panel plane.
    verifyError(b => { b.parts.push({ ...obstacle('street-prop', -108, -100), shape: 'cylinder' }); }, /door: front view obscured by part "street-prop"/);
  });

  it('checks the door-to-pavement lane even when an obstacle is not a listed collider', () => {
    verifyError(b => { b.parts.push(obstacle('bollard', -178, -28)); }, /entrance clearance: blocked by part "bollard"/);
    verifyError(b => { b.clearance.z1 = -20; }, /entrance clearance: corridor must fit.*pavement Z 0/);
    verifyError(b => { b.clearance.z0 = -250; }, /entrance clearance: corridor must fit/);
    verifyError(b => { b.clearance.x += 50; }, /entrance clearance: corridor must fit/);
    verifyError(b => { b.clearance.height = 100; }, /entrance clearance: corridor must fit/);
  });

  it('requires the correct canonical part IDs, without missing, extra or duplicate proxies', () => {
    verifyError(b => { b.colliders = ['awning', 'awning']; }, /colliders: unexpected part "awning"[\s\S]*duplicate part "awning"[\s\S]*missing part "hall"/);
    verifyError(b => { b.silhouette = ['hall', 'phantom']; }, /silhouette: unexpected part "phantom"[\s\S]*missing part "roof"/);
  });
});
