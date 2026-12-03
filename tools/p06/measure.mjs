// Run against the fixed, verified, disposable installation. Refuse mocks and arbitrary targets.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepare, backend, proxy } from './runtime.mjs';
import { snapshot, check } from './control.mjs';
import { launch, profile, appGates, residue, tid, login, logout, stockLogin } from './browser.mjs';
import { probeOfficialAdmin, probeOfficialLimited, officialStorage } from './official.mjs';
import { names, titles } from '../p01/lab-guard.mjs';
const [layout = 'official', transition] = process.argv.slice(2);
const stable = transition === '--stable-path-upgrade';
const upgrade = stable || transition === '--upgrade';
check(
  ['official', 'fallback'].includes(layout) && process.argv.length <= 4 && (!transition || upgrade),
  'Specify layout and optional --upgrade or --stable-path-upgrade',
);
const lab = prepare(upgrade, stable),
  { browser, close } = await launch();
const record = {
  layout,
  utc: new Date().toISOString(),
  revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  browser: browser.version(),
  packageReceipts: {},
  cases: {},
};
const officialPath = layout === 'official' ? 'web/official/index.html' : 'web/stock.html';
function stage(op) {
  const args = ['tools/p06/lab/web.mjs', op, ...(['assemble', 'reapply'].includes(op) ? [layout] : [])];
  const info = JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8' }));
  record.packageReceipts[op] = JSON.parse(readFileSync(info.receipt, 'utf8'));
  return info.webdir;
}
function failReason(e) {
  return e.safe
    ? e.message
    : e.name === 'TimeoutError'
      ? 'Timed out waiting for required state'
      : `Runner or integration error (${e.name})`;
}
async function test(name, fn) {
  try {
    const data = await fn();
    record.cases[name] = { status: 'PASS', ...data };
    console.log(name, 'PASS');
    return true;
  } catch (e) {
    record.cases[name] = { status: 'FAIL', reason: failReason(e) };
    console.log(name, 'FAIL', record.cases[name].reason);
    return false;
  }
}
const credentials = (role) => ({ username: names[role], password: lab.state.passwords[role] });
const expected = {
  serverName: lab.state.serverName,
  serverId: lab.state.serverId,
  libraryNames: ['Shared', 'Restricted', 'Empty'].map((n) => 'P01 ' + n + ' Library'),
};
let baseline = lab.handoff?.baseline;
if (upgrade)
  record.upgrade = {
    dataPaths: stable ? 'unchanged' : 'relocated offline copy',
    from: lab.handoff.version,
    to: '12.4.0',
    baseline: lab.handoff.baseline,
    stockVerified: lab.handoff.stockVerified,
    candidateVerified: lab.handoff.candidateVerified,
    priorWebSha256: lab.handoff.webPackageSha256,
    priorServerSha256: lab.handoff.serverPackageSha256,
  };
async function stateCheck() {
  const now = await snapshot(lab);
  baseline ??= now;
  check(now.digest === baseline.digest, 'Semantic baseline changed');
  if (stable)
    check(
      now.libraryIds === 3 &&
        now.readerAFirstMovieWatched === true &&
        now.readerASecondMovieResumeSeconds === 102,
      'Missing migrated library IDs or media-state sentinel',
    );
  return now;
}
async function installed(path, mode, web, fn) {
  const addr = await lab.serve(web, mode);
  try {
    check(addr === path, 'Wrong deployment address');
    await fn();
  } finally {
    await lab.shutdown();
  }
}
async function switchToLimited(pg) {
  await logout(pg);
  await login(pg, lab.state, 'b');
  await tid(pg, 'movie-list').getByText(titles[0], { exact: true }).waitFor();
  check(
    !(await tid(pg, 'official-dashboard').count()) && !(await tid(pg, 'details').count()),
    'Stale admin role or details',
  );
  for (let i = 0; i < 3; i++) {
    await tid(pg, 'movie-list').getByText(titles[i], { exact: true }).waitFor();
    check(!(await pg.getByText(titles[3], { exact: true }).count()), 'Stale admin-only movie');
    if (i < 2) await tid(pg, 'pager-next').click();
  }
  check(!(await tid(pg, 'pager-next').isEnabled()), 'Unexpected fourth limited-user page');
  return true;
}
async function officialGates(id, base, web) {
  const h = await profile(browser, base, web);
  try {
    h.setLabel('mixed');
    const pg = await h.c.newPage();
    await pg.goto(base + '/web/');
    await login(pg, lab.state, 'admin');
    await tid(pg, 'official-dashboard').waitFor();
    // Select actual admin-only data before the transition, not a vacant view.
    for (let i = 0; i < 3; i++) {
      await tid(pg, 'movie-list').getByText(titles[i], { exact: true }).waitFor();
      await tid(pg, 'pager-next').click();
    }
    await tid(pg, 'movie-list').getByText(titles[3], { exact: true }).waitFor();
    await pg.locator('[data-testid^="movie-select-"]').click();
    await tid(pg, 'details').waitFor();
    await test(id + '-dashboard', async () => {
      const result = await probeOfficialAdmin({
        context: h.c,
        jtPage: pg,
        baseUrl: base,
        officialPath,
        admin: credentials('admin'),
        expected,
      });
      const switched = await result.afterSwitch(() => switchToLimited(pg));
      await h.drain();
      const b = h.summary('mixed');
      check(
        !b.credentialNavigation &&
          !b.credentialBoundary &&
          !b.externalSockets &&
          !b.externalInitiators.other,
        'Official credential or network boundary failed',
      );
      return {
        ...result.evidence,
        switched,
        externalAttempts: b.external,
        externalInitiators: b.externalInitiators,
        outsidePrefix: b.outsidePrefix,
      };
    });
  } finally {
    await h.c.close();
  }
  const limited = await profile(browser, base, web);
  try {
    limited.setLabel('limited');
    const pg = await limited.c.newPage();
    await pg.goto(base + '/web/index.html');
    await login(pg, lab.state, 'b');
    await test(id + '-limited', async () => {
      const result = await probeOfficialLimited({
        context: limited.c,
        jtPage: pg,
        baseUrl: base,
        officialPath,
        limited: credentials('b'),
      });
      const b = limited.summary('limited');
      check(
        !b.credentialNavigation &&
          !b.credentialBoundary &&
          !b.externalSockets &&
          !b.externalInitiators.other,
        'Official limited boundary failed',
      );
      return {
        ...result,
        externalAttempts: b.external,
        externalInitiators: b.externalInitiators,
        outsidePrefix: b.outsidePrefix,
      };
    });
  } finally {
    await limited.c.close();
  }
}
async function cycle(which, mode, stock, candidate, restored) {
  const base = mode === 'root' ? backend : proxy + '/family';
  const id = which + '-' + mode;
  const warm = await profile(browser, base, candidate, true);
  let pg;
  try {
    await installed(base, mode, stock, async () => {
      await test(id + '-before', stateCheck);
      pg = await warm.c.newPage();
      await test(id + '-preused-stock', async () => {
        const result = await stockLogin(pg, base, lab.state);
        return { ...result, stockStores: await officialStorage(pg) };
      });
    });
    await installed(base, mode, candidate, async () => {
      const fresh = await profile(browser, base, candidate);
      try {
        const cleanPg = await fresh.c.newPage();
        if (!(await test(id + '-clean', () => appGates(fresh, cleanPg, lab.state))))
          record.cases[id + '-clean'].audit = fresh.summary('app');
      } finally {
        await fresh.c.close();
      }
      if (
        !(await test(id + '-preused', async () => {
          check(
            record.cases[id + '-preused-stock']?.status === 'PASS',
            'No qualified prior stock session',
          );
          return appGates(warm, pg, lab.state);
        }))
      )
        record.cases[id + '-preused'].audit = warm.summary('app');
      await officialGates(id, base, candidate);
      await test(id + '-after', stateCheck);
    });
    await installed(base, mode, restored, async () => {
      await test(id + '-rollback', async () => {
        const h = await profile(browser, base, restored);
        try {
          const pg = await h.c.newPage();
          const state = await stateCheck(),
            clean = await stockLogin(pg, base, lab.state);
          check(
            record.cases[id + '-preused']?.status === 'PASS',
            'No qualified warm profile for rollback',
          );
          warm.setLabel('restored');
          const preused = await stockLogin(warm.c.pages()[0], base, lab.state, 'b', true);
          return { ...state, ...clean, preused };
        } finally {
          await h.c.close();
        }
      });
    });
  } finally {
    await warm.c.close();
  }
}
try {
  const original = stage('init');
  stage('backup');
  const candidate = stage('assemble'),
    restored = stage('restore');
  for (const mode of ['root', 'prefix'])
    await cycle(upgrade ? 'upgrade' : 'replacement', mode, original, candidate, restored);
  if (!upgrade) {
    const stock = stage('reinstall'),
      reapplied = stage('reapply');
    for (const mode of ['root', 'prefix']) await cycle('reapply', mode, stock, reapplied, restored);
  }
} catch (e) {
  record.interrupted = failReason(e);
  console.log('Run interrupted:', record.interrupted);
  process.exitCode = 1;
} finally {
  try {
    await lab.shutdown();
    if (stable)
      await test('offline-backup-after', () => ({ files: lab.verifyBackup().files, unchanged: true }));
  } finally {
    await close();
  }
  if (!Object.keys(record.cases).length || Object.values(record.cases).some((c) => c.status !== 'PASS'))
    process.exitCode = 1;
  for (const dst of [
    join(lab.work, 'measurement.json'),
    join(
      lab.dir,
      'p06-runtime',
      (stable ? 'stable-upgrade-' : upgrade ? 'upgrade-' : 'latest-') + layout + '.json',
    ),
  ])
    writeFileSync(dst, JSON.stringify(record, null, 2) + '\n', { mode: 0o600 });
}
