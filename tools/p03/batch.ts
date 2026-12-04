// Node-only survey instruments. No browser, live catalogue, renderer or saved placement history.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { composeBuilding } from '../../src/generation/buildings/compose.ts';
import { buildStreet, planStreet } from '../../src/generation/streets/plan.ts';
import { parcelQuery } from '../../src/generation/streets/regions.ts';
import {
  PROFILE,
  type Rect,
  type StreetPlan,
  type StreetRow,
} from '../../src/generation/streets/types.ts';
import { edits, fixtures, names, mediaKey } from '../../apps/workshop/fixtures/streets.ts';
import { inspectBuilding } from '../../apps/workshop/geometry.ts';
import { inspectStreet } from '../../apps/workshop/street-oracle.ts';

const out = 'dist/p03-run';
mkdirSync(out + '/plans', { recursive: true });
const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const problems: { case: string; reason: string }[] = [];
let current = 'initial';
const check = (value: unknown, reason: string) => {
  if (!value) problems.push({ case: current, reason });
};
const planDigests: Record<string, string> = {};
const report = {
  schema: 1,
  revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  dirty: Boolean(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim()),
  node: process.versions.node,
  profile: PROFILE,
  planDigests,
  cases: {} as Record<string, unknown>,
  edits: [] as unknown[],
  controls: {} as Record<string, unknown>,
  errors: problems,
  pass: false,
};
function directory(rows: readonly StreetRow[]) {
  return new Map(rows.map((r) => [mediaKey(r), r]));
}
function descriptors(plan: StreetPlan, rows: StreetRow[], validate = false) {
  const index = directory(rows),
    map: Record<string, string> = {};
  for (const lot of plan.parcels) {
    const r = index.get(lot.key);
    if (!r) {
      check(false, `unauthorised ${lot.key}`);
      continue;
    }
    const b = composeBuilding(r.input, lot.plot);
    map[lot.key] = sha(b);
    if (validate) for (const err of inspectBuilding(b).errors) check(false, err);
  }
  return Object.entries(map).sort(([a], [b]) => cmp(a, b));
}
const page = (rows: StreetRow[], width: number) =>
  Array.from({ length: Math.ceil(rows.length / width) }, (_, n) =>
    rows.slice(n * width, (n + 1) * width),
  );
function orders(rows: StreetRow[]) {
  const p8 = page(rows, 8),
    p17 = page(rows, 17);
  return [
    { name: 'page-1', pages: page(rows, 1) },
    {
      name: 'reversed-page-and-row',
      pages: page(rows, 11)
        .reverse()
        .map((p) => p.reverse()),
    },
    { name: 'odd-even-pages', pages: [...p8.filter((_, i) => i % 2), ...p8.filter((_, i) => !(i % 2))] },
    {
      name: 'key-shuffle',
      pages: page(
        [...rows].sort((a, b) => cmp(sha(['survey', mediaKey(a)]), sha(['survey', mediaKey(b)]))),
        7,
      ),
    },
    { name: 'rotated-pages', pages: [...p17.slice(1), ...p17.slice(0, 1)] },
    { name: 'overlapping-pages', pages: p8.map((p, i) => (i ? [p8[i - 1].at(-1)!, ...p] : p)) },
  ];
}
function regionChecks(plan: StreetPlan) {
  const size = PROFILE.regionSize,
    boxes = plan.parcels.map((p) => p.bounds),
    all: Rect = [
      Math.min(0, ...boxes.map((b) => b[0])) - size,
      Math.min(0, ...boxes.map((b) => b[1])) - size,
      Math.max(0, ...boxes.map((b) => b[2])) + size,
      Math.max(0, ...boxes.map((b) => b[3])) + size,
    ];
  const overlaps = (a: Rect, b: Rect) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  let queries = 0,
    differences = 0,
    straddlers = 0;
  const signs = new Set<string>();
  function probe(q: Rect) {
    queries++;
    const want = plan.parcels
      .filter((p) => overlaps(p.bounds, q))
      .map((p) => p.key)
      .sort();
    const got = parcelQuery(plan, q)
      .map((p) => p.key)
      .sort();
    if (JSON.stringify(want) !== JSON.stringify(got)) {
      differences++;
      check(false, `region ${JSON.stringify(q)}: expected ${want.join('|')}, got ${got.join('|')}`);
    }
  }
  probe(all);
  for (const axis of [0, 1] as const) {
    for (let i = Math.floor(all[axis] / size); i <= Math.ceil(all[axis + 2] / size); i++) {
      const edge = i * size;
      signs.add(`${axis}:${Math.sign(i)}`);
      for (const delta of [-1, 0, 1]) {
        const q: Rect = [...all];
        q[axis] = edge + delta;
        q[axis + 2] = edge + delta + 1;
        probe(q);
      }
    }
  }
  for (const lot of plan.parcels) {
    const [x0, z0, x1, z1] = lot.bounds;
    if (
      Math.floor(x0 / size) !== Math.floor((x1 - 1) / size) ||
      Math.floor(z0 / size) !== Math.floor((z1 - 1) / size)
    )
      straddlers++;
    probe(lot.bounds);
    probe([x1, z1, x1 + 1, z1 + 1]);
    probe([x0 - 1, z0 - 1, x0, z0]);
    check(
      lot.owner[0] === Math.floor(lot.origin[0] / size) &&
        lot.owner[1] === Math.floor(lot.origin[2] / size),
      `${lot.key} signed owner mismatch`,
    );
  }
  return { queries, differences, straddlers, seamSigns: [...signs].sort() };
}
function inspect(plan: StreetPlan, rows: StreetRow[]) {
  const index = directory(rows),
    sorted = [...plan.parcels].sort((a, b) => a.block - b.block || a.slot - b.slot);
  check(
    JSON.stringify([...index.keys()].sort()) === JSON.stringify(sorted.map((p) => p.key).sort()),
    'authorised identity inventory mismatch',
  );
  const runs = new Map<string, number[]>(),
    seenGroups = new Map<string, number[]>();
  sorted.forEach((p, i) => {
    const r = index.get(p.key);
    if (!r) return;
    const list = seenGroups.get(p.group) ?? [];
    list.push(i);
    seenGroups.set(p.group, list);
    if (p.collection) {
      const k = JSON.stringify([p.group, p.collection]),
        a = runs.get(k) ?? [];
      a.push(i);
      runs.set(k, a);
    }
  });
  for (const [k, indices] of [...seenGroups, ...runs])
    check(indices.at(-1)! - indices[0] + 1 === indices.length, `${k}: discontiguous group/collection`);
  const audit = inspectStreet(plan, rows);
  for (const err of audit.errors) check(false, err);
  check(audit.reached === index.size, `reachable ${audit.reached} of ${index.size}`);
  return {
    audit,
    groups: Object.fromEntries([...seenGroups].map(([k, v]) => [k, v.length])),
    collectionRuns: runs.size,
    regions: regionChecks(plan),
  };
}
function displacement(before: StreetPlan, after: StreetPlan, affected: string[]) {
  const old = new Map(before.parcels.map((p) => [p.key, p]));
  const moves = [];
  const byGroup: Record<string, { shared: number; moved: number }> = {};
  let shared = 0,
    outside = 0,
    total = 0,
    max = 0;
  for (const p of after.parcels) {
    const q = old.get(p.key);
    if (!q) continue;
    shared++;
    const transition = q.group === p.group ? q.group : `${q.group} -> ${p.group}`;
    const group = (byGroup[transition] ??= { shared: 0, moved: 0 });
    group.shared++;
    if (q.id === p.id && q.origin.every((v, i) => v === p.origin[i]) && q.facing === p.facing) continue;
    group.moved++;
    const cm = Math.hypot(q.origin[0] - p.origin[0], q.origin[2] - p.origin[2]);
    total += cm;
    max = Math.max(cm, max);
    const unrelated = !affected.includes(q.group) && !affected.includes(p.group);
    if (unrelated) outside++;
    moves.push({
      key: p.key,
      from: q.id,
      to: p.id,
      old: q.origin,
      now: p.origin,
      horizontalCm: Math.round(cm),
      unrelated,
    });
  }
  return {
    shared,
    moved: moves.length,
    movedInside: moves.length - outside,
    movedOutside: outside,
    movedFraction: shared ? moves.length / shared : 0,
    maxHorizontalCm: Math.round(max),
    meanAmongMovedCm: moves.length ? Math.round(total / moves.length) : 0,
    meanAmongSharedCm: shared ? Math.round(total / shared) : 0,
    byGroup,
    moves,
  };
}
for (const name of names) {
  current = name;
  try {
    const rows = fixtures[name],
      initialRows = sha(rows),
      plan = planStreet(rows),
      digest = sha(plan),
      inventory = descriptors(plan, rows, true),
      buildings = sha(inventory);
    planDigests[name] = digest;
    writeFileSync(`${out}/plans/${name}.json`, JSON.stringify(plan) + '\n');
    const findings = inspect(plan, rows),
      variants = [];
    if (name === 'blocks') {
      check(findings.regions.straddlers > 0, 'no occupied multi-cell reservation');
      check(findings.audit.maxGrade > 0, 'grade not exercised');
      check(new Set(plan.parcels.map((p) => p.facing)).size === 2, 'both facings not exercised');
    }
    for (const { name: order, pages } of orders(rows)) {
      const feed = pages.flat(),
        v = planStreet(feed),
        planHash = sha(v),
        variant = descriptors(v, feed),
        buildingHash = sha(variant);
      variants.push({ order, pageCount: pages.length, submitted: feed.length, planHash, buildingHash });
      check(planHash === digest, `plan order mismatch: ${order}`);
      if (buildingHash !== buildings) {
        const actual = new Map(variant);
        for (const [key, h] of inventory)
          check(actual.get(key) === h, `building order mismatch: ${order} ${key}`);
        check(false, `descriptor inventory mismatch: ${order}`);
      }
    }
    const work = buildStreet(rows);
    let r = work.next(),
      yields = 0;
    while (!r.done) {
      yields++;
      r = work.next();
    }
    check(sha(r.value) === digest, 'cooperative vs synchronous plan mismatch');
    check(sha(rows) === initialRows, 'planner mutated its authorised inputs');
    if (name === 'blocks')
      check(yields >= Math.ceil(rows.length / 8), 'planning not sliced at block scale');
    report.cases[name] = {
      expected: rows.length,
      plots: plan.parcels.length,
      blocks: new Set(plan.parcels.map((p) => p.block)).size,
      nodes: plan.nodes.length,
      edges: plan.edges.length,
      surfaces: plan.surfaces.length,
      planHash: digest,
      buildingHash: buildings,
      descriptorInventory: inventory,
      yields,
      ...findings,
      variants,
    };
    console.log(
      `${name}: ${findings.audit.reached}/${rows.length} doors; ${findings.regions.queries} index queries; 6 order trials.`,
    );
  } catch (e) {
    check(false, e instanceof Error ? e.message : 'Unknown error');
  }
}
for (const c of edits) {
  current = c.name;
  try {
    const a = planStreet(c.before),
      b = planStreet(c.after);
    const baseline = inspect(a, c.before).audit,
      changed = inspect(b, c.after).audit;
    const d = displacement(a, b, c.affected);
    report.edits.push({
      name: c.name,
      affected: c.affected,
      before: sha(a),
      after: sha(b),
      reachableBefore: baseline.reached,
      reachableAfter: changed.reached,
      ...d,
    });
    if (c.kind === 'capacity') check(d.movedOutside === 0, 'unrelated relocation despite spare capacity');
    if (c.kind === 'same')
      check(d.moved === 0 && sha(a) === sha(b), 'display or status changed the plan');
    console.log(
      `${c.name}: ${d.moved}/${d.shared} moved; ${d.movedOutside} outside affected groups; maximum ${d.maxHorizontalCm} cm.`,
    );
  } catch (e) {
    check(false, e instanceof Error ? e.message : 'Unknown error');
  }
}
current = 'conflicting-page';
const film = fixtures.short[0];
let rejected = false;
try {
  planStreet([film, { ...film, input: { ...film.input, genres: ['Horror'] } }]);
} catch {
  rejected = true;
}
check(rejected, 'conflicting duplicate accepted');
report.controls = { conflictingPageRejected: rejected };
// Extra observation after the protocol pilot: compare the already declared full and restricted snapshots.
// This is not a new acceptance criterion and does not grant permission to retain a previous layout.
current = 'restricted-change';
try {
  const full = planStreet(fixtures.blocks),
    restricted = planStreet(fixtures.restricted);
  report.controls.restrictedRelocation = displacement(full, restricted, [
    ...new Set(full.parcels.map((p) => p.group)),
  ]);
} catch (e) {
  check(false, e instanceof Error ? e.message : 'Unknown error');
}
report.pass = problems.length === 0;
writeFileSync(out + '/node.json', JSON.stringify(report, null, 2) + '\n');
if (!report.pass) {
  console.error(`${problems.length} failures; first 12:`, JSON.stringify(problems.slice(0, 12)));
  process.exitCode = 1;
}
