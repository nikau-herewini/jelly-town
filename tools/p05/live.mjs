// Entry point: no provisioning, installs, resets, raw logs or fixture fallback.
import { lstatSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

process.umask(0o077);
const cases = Object.fromEntries(['preflight', 'stock-b', 'i3-direct', 'i3-encode', 'i3-direct-healthy-return', 'i3-denied', 'i3-stale-world', 'i4-clean', 'i4-create-failure', 'privacy'].map(k => [k, { status: 'BLOCKED' }]));
const evidence = { protocol: 'P05', pairing: 'real-lab', utc: new Date().toISOString(), cases,
  humanKeyboardOnly: 'NOT TESTED', screenReaderBrowser: 'NOT TESTED', accessibilityVerdict: 'OPEN' };
if (!process.env.PWDEBUG && !process.env.DEBUG && !process.env.NODE_DEBUG) {
  try { await (await import('./live-run.mjs')).run(evidence); }
  catch { evidence.interrupted = 'runner or dependency failure'; }
} else evidence.interrupted = 'unset browser and node debug options';
try {
  mkdirSync('dist/p05-live', { recursive: true, mode: 0o700 });
  if (realpathSync('dist/p05-live') !== resolve('dist/p05-live')) throw new Error();
  const path = 'dist/p05-live/run.json';
  try {
    const previous = lstatSync(path);
    if (!previous.isFile() || previous.uid !== process.getuid() || previous.nlink !== 1 || (previous.mode & 0o077)) throw new Error();
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  writeFileSync(path, JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 });
} catch { evidence.interrupted = 'could not write private evidence'; }
for (const [label, result] of Object.entries(cases)) console.log(`${label}: ${result.status}${result.reason ? ' - ' + result.reason : ''}`);
if (evidence.interrupted) console.log(evidence.interrupted);
if (evidence.interrupted || Object.values(cases).some(r => r.status !== 'PASS')) process.exitCode = 1;
