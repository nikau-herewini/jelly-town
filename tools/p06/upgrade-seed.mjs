// Development only. Prepare fresh 12.2 state for an offline upgrade; never open existing server state.
import {
  closeSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync,
  readFileSync, readdirSync, readlinkSync, realpathSync, statSync, writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { gunzipSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import { names, readPrivate, requireLab, titles } from '../p01/lab-guard.mjs';
import { login, logout, tid } from './browser.mjs';
import { check, digest, snapshot } from './control.mjs';
import { stateInventory } from './offline-backup.mjs';

const port = 18802;
const address = 'http://127.0.0.1:18802';
const fromVersion = '12.2.0';
const packageVersion = '12.2+deb12';
const fingerprint = '4918AABC486CA052358D778D49023CD01DE21A7B';
const repo = 'https://repo.jellyfin.org/debian/';
const groups = ['Shared', 'Restricted', 'Empty'];
const requestAgent = device => `MediaBrowser Client="P06 Upgrade Seed", Version="1", Device="Disposable", DeviceId="${device}"`;

function owned(path, type, privateMode = true) {
  const s = lstatSync(path);
  check(realpathSync(path) === path && s.uid === process.getuid() && (type === 'dir' ? s.isDirectory() : s.isFile()) && (!privateMode || !(s.mode & 0o077)), 'Unsafe seed input or directory');
  return path;
}
function write(path, data) { writeFileSync(path, data, { flag: 'wx', mode: 0o600 }); }
function json(path, data) { write(path, JSON.stringify(data, null, 2) + '\n'); }

function offlineBackup(work) {
  check(!sockets().length, 'Cannot back up while the seed port is listening');
  const original = stateInventory(work);
  const dst = join(work, 'backup12.2');
  mkdirSync(dst, { mode: 0o700 });
  owned(dst, 'dir');
  for (const n of ['config', 'data']) cpSync(join(work, n), join(dst, n), { recursive: true, force: false, errorOnExist: true });
  for (const measured of [stateInventory(work), stateInventory(dst)]) {
    check(original.files > 0 && measured.files === original.files && measured.sha256 === original.sha256, 'Offline backup differs from seed config/data');
  }
  return original;
}

function run(cmd, args, timeout = 30_000) {
  return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout });
}
function sockets() {
  return ['tcp', 'tcp6'].flatMap(table => readFileSync('/proc/net/' + table, 'utf8').trim().split('\n').slice(1)
    .map(row => row.trim().split(/\s+/)).filter(r => r[3] === '0A' && parseInt(r[1].split(':')[1], 16) === port)
    .map(r => [table, r[1].split(':')[0], r[9]]));
}
function qualify(child, exe, args) {
  check(child?.pid && child.exitCode === null && child.signalCode === null, 'Seed server is not running');
  const p = '/proc/' + child.pid;
  check(statSync(p).uid === process.getuid() && readlinkSync(p + '/exe') === exe, 'Unexpected seed executable');
  const cmd = readFileSync(p + '/cmdline', 'utf8').split('\0').slice(0, -1);
  check(JSON.stringify(cmd) === JSON.stringify([exe, ...args]), 'Unexpected seed command line');
  const found = sockets();
  check(found.length === 1 && found[0][0] === 'tcp' && found[0][1] === '0100007F', 'Seed listener is not uniquely IPv4 loopback');
  check(readdirSync(p + '/fd').some(fd => {
    try { return readlinkSync(p + '/fd/' + fd) === `socket:[${found[0][2]}]`; } catch { return false; }
  }), 'Seed process does not own the listener');
}

function packages(dir, work) {
  const download = join(dir, 'download');
  const formats = [['jf-InRelease', 'jf-Packages.gz', 'jf.keyring'], ['InRelease', 'Packages.gz', 'repo.keyring']];
  const inputs = formats.map(([rel, idx, key]) => [join(download, rel), join(download, idx), join(dir, 'verify', key)])
    .find(set => set.every(path => existsSync(path)));
  check(inputs, 'No complete signed P01 release, index, and keyring');
  const [signed, index, keyring] = inputs.map(path => owned(path, 'file'));
  const release = join(work, 'Release');
  const status = run('gpgv', ['--keyring', keyring, '--status-fd', '1', '--output', release, signed]);
  check(status.split('\n').some(line => line.startsWith(`[GNUPG:] VALIDSIG ${fingerprint} `)), 'Wrong signed index fingerprint');
  const data = readFileSync(release, 'utf8');
  check(/^Codename: bookworm$/m.test(data) && /^Origin: Jellyfin$/m.test(data), 'Unexpected signed release');
  const rows = /^SHA256:\n((?:[ \t]+[^\n]+\n)+)/m.exec(data)?.[1].trim().split('\n') ?? [];
  const records = rows.map(row => row.trim().split(/\s+/)).filter(r => r[2] === 'main/binary-amd64/Packages.gz');
  const compressed = readFileSync(index);
  check(records.length === 1 && records[0][0] === digest(compressed) && Number(records[0][1]) === compressed.length, 'Package index differs from signed release');
  const stanzas = gunzipSync(compressed).toString('utf8').split(/\n\n+/).map(stanza => Object.fromEntries(
    [...stanza.matchAll(/^([\w-]+): (.*)$/gm)].map(([, key, value]) => [key, value]),
  ));
  const receipt = { version: fromVersion, indexSha256: records[0][0], packages: {} };
  for (const [pkg, arch] of [['jellyfin-server', 'amd64'], ['jellyfin-web', 'all']]) {
    const file = `${pkg}_${packageVersion}_${arch}.deb`;
    const matches = stanzas.filter(row => row.Package === pkg && row.Version === packageVersion && row.Architecture === arch);
    check(matches.length === 1, 'Missing exact lower package in signed index: ' + pkg);
    const { Filename, SHA256, Size } = matches[0];
    check(Filename === 'pool/main/j/jellyfin/' + file && /^[0-9a-f]{64}$/.test(SHA256) && /^\d+$/.test(Size), 'Unexpected lower package metadata');
    const deb = join(work, file);
    const cached = join(download, file);
    if (existsSync(cached)) copyFileSync(owned(cached, 'file'), deb);
    else run('curl', ['--fail', '--silent', '--show-error', '--location', '--proto', '=https', '--proto-redir', '=https', '--max-time', '100', '-o', deb, repo + Filename], 105_000);
    const payload = readFileSync(deb);
    check(payload.length === Number(Size) && digest(payload) === SHA256, 'Lower package hash or size mismatch: ' + pkg);
    for (const [field, value] of [['Package', pkg], ['Version', packageVersion], ['Architecture', arch]]) {
      check(run('dpkg-deb', ['-f', deb, field]).trim() === value, 'Lower package identity mismatch');
    }
    run('dpkg-deb', ['-x', deb, join(work, 'package')]);
    receipt.packages[pkg] = { file, sha256: SHA256 };
  }
  return receipt;
}

function fixtures(dir, work) {
  const manifest = readPrivate(dir, 'fixtures.json');
  check(manifest.length === titles.length, 'Unexpected P01 fixture count');
  const media = join(work, 'media');
  for (const group of groups) mkdirSync(join(media, group));
  for (const [i, title] of titles.entries()) {
    const folder = join(i === 3 ? 'Restricted' : 'Shared', title);
    const dst = join(media, folder);
    mkdirSync(dst);
    const movie = title + (i === 1 ? '.mkv' : '.mp4');
    const src = name => owned(join(dir, 'media', folder, name), 'file');
    const bytes = readFileSync(src(movie));
    check(manifest[i].title === title && bytes.length === manifest[i].bytes && digest(bytes) === manifest[i].sha256 && Math.abs(Number(manifest[i].format.duration) - 360) <= 1, 'P01 fixture bytes do not match the manifest');
    write(join(dst, movie), bytes);
    for (const n of ['movie.nfo', ...(i === 2 ? [] : ['poster.png']), ...(i === 1 ? [title + '.eng.srt'] : [])]) {
      write(join(dst, n), readFileSync(src(n)));
    }
  }
}

function candidateWeb(work, stock) {
  const web = join(work, 'candidate-web');
  const build = fileURLToPath(new URL('../../dist/p06/', import.meta.url));
  mkdirSync(web);
  mkdirSync(join(web, 'p06-assets'));
  const entry = readFileSync(join(build, 'index.html'), 'utf8');
  check(entry.includes('data-jelly-town-entry="p06"'), 'Build a P06 candidate first');
  write(join(web, 'index.html'), entry);
  // Root user smoke only; no official dashboard layout is qualified against 12.2.
  for (const f of readdirSync(join(build, 'p06-assets'))) {
    check(/^(?:[\w.-]+\.(?:js|css)|notices\.md)$/.test(f), 'Unexpected candidate asset');
    write(join(web, 'p06-assets', f), readFileSync(owned(join(build, 'p06-assets', f), 'file', false)));
  }
  check(existsSync(join(stock, 'index.html')), 'Missing stock package web entry');
  return web;
}

function server(dir, work) {
  const exe = owned(join(work, 'package/usr/lib/jellyfin/bin/jellyfin'), 'file', false);
  const ff = join(dir, 'sysroot/usr/lib/jellyfin-ffmpeg');
  const paths = [join(ff, 'lib'), join(dir, 'sysroot/usr/lib/x86_64-linux-gnu')];
  const quote = s => "'" + s.replaceAll("'", "'\\''") + "'";
  // Scope the pinned loader paths to FFmpeg/ffprobe; never replace the older server's native libraries.
  for (const bin of ['ffmpeg', 'ffprobe']) {
    const target = owned(join(ff, bin), 'file', false);
    writeFileSync(join(work, bin), `#!/bin/sh\nexport LD_LIBRARY_PATH=${quote(paths.join(':'))}\nexec ${quote(target)} "$@"\n`, { flag: 'wx', mode: 0o700 });
  }
  const denied = 'http://127.0.0.1:0';
  const env = { HOME: join(work, 'home'), TMPDIR: join(work, 'tmp'), PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8',
    DOTNET_BUNDLE_EXTRACT_BASE_DIR: join(work, 'tmp/.net'),
    http_proxy: denied, https_proxy: denied, all_proxy: denied, HTTP_PROXY: denied, HTTPS_PROXY: denied, ALL_PROXY: denied };
  let child, args, exited, state;
  const own = () => qualify(child, exe, args);
  const request = async (route, method = 'GET', body, token, device = randomUUID()) => {
    own();
    const url = new URL(route, address);
    check(route.startsWith('/') && url.origin === address && !url.username && !url.password, 'Unexpected seed API destination');
    const r = await fetch(url, { method, redirect: 'error', signal: AbortSignal.timeout(10_000), headers: {
      Authorization: requestAgent(device) + (token ? `, Token="${token}"` : ''), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok && r.status === 503 && url.pathname === '/System/Info/Public') {
      const err = Error('Lower API is still in its startup phase');
      err.starting = true;
      throw err;
    }
    check(r.ok, `Seed API ${method} ${url.pathname.replace(/[a-f0-9-]{32,}/gi, ':id')}: HTTP ${r.status}`);
    return r.headers.get('content-type')?.includes('application/json') ? r.json() : null;
  };
  async function info(fresh = false) {
    const x = await request('/System/Info/Public');
    if (!x?.Id || x.StartupWizardCompleted == null) {
      const err = Error('Lower public API did not report a server identity and wizard state');
      err.starting = true;
      throw err;
    }
    check(x.Version === fromVersion && x.StartupWizardCompleted === !fresh, 'Wrong seed version or wizard state');
    if (state) check(x.Id === state.serverId && (fresh || x.ServerName === state.serverName), 'Wrong seed identity');
    return x;
  }
  async function start(web, fresh = false) {
    check(!child && !sockets().length, 'Seed port is already occupied');
    args = ['--datadir', join(work, 'data'), '--configdir', join(work, 'config'), '--cachedir', join(work, 'cache'),
      '--logdir', join(work, 'log'), '--webdir', web, '--ffmpeg', join(work, 'ffmpeg'), '--service'];
    const fd = openSync(join(work, 'log/server-private.log'), 'a', 0o600);
    try {
      child = spawn('prlimit', ['--core=0', '--', exe, ...args], { cwd: work, env, stdio: ['ignore', fd, fd] });
      exited = new Promise(resolve => {
        child.once('exit', (code, signal) => resolve({ code, signal }));
        child.once('error', () => resolve({ failed: true }));
      });
    } finally { closeSync(fd); }
    for (let i = 0; i < 150; i++) {
      check(child.pid && child.exitCode === null && child.signalCode === null, 'Lower server exited before qualification');
      try { own(); } catch { await sleep(200); continue; }
      try { return await info(fresh); } catch (e) {
        if (!e.starting && !(e instanceof TypeError)) throw e;
        await sleep(200);
      }
    }
    check(false, 'Lower listener or public wizard status was not qualified');
  }
  async function stop() {
    if (!child) return;
    if (child.pid && child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    const timeout = Symbol();
    let result = await Promise.race([exited, sleep(20_000, timeout, { ref: false })]);
    if (result === timeout) {
      // The setup host can discard a signal before the main host takes the listener.
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      result = await Promise.race([exited, sleep(10_000, timeout, { ref: false })]);
    }
    if (result === timeout && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      result = await exited;
    }
    child = null;
    check(result.code === 0 && !result.signal && !sockets().length, 'Lower server did not stop cleanly' + (result.signal ? ': ' + result.signal : ''));
  }
  return { start, stop, request, own, verify: () => info(), address: () => address,
    get state() { return state; }, set state(x) { state = x; } };
}

async function as(lab, role, fn) {
  await lab.verify();
  const device = randomUUID();
  const auth = await lab.request('/Users/AuthenticateByName', 'POST', { Username: names[role], Pw: lab.state.passwords[role] }, null, device);
  check(auth?.AccessToken && auth.User?.Name === names[role] && !!auth.User.Policy?.IsAdministrator === (role === 'admin'), 'Unexpected seed user');
  const req = (route, method, body) => lab.request(route, method, body, auth.AccessToken, device);
  try { return await fn(req); } finally { await req('/Sessions/Logout', 'POST'); }
}

async function setup(lab, work, info) {
  const device = randomUUID();
  const req = (route, method, body) => lab.request(route, method, body, null, device);
  // start() already checked the exact spawn, listener, version, and incomplete wizard.
  await req('/Startup/User');
  lab.state = { serverId: info.Id, serverName: 'Jelly Town P06 Upgrade Seed',
    passwords: Object.fromEntries(Object.keys(names).map(k => [k, randomBytes(24).toString('base64url')])) };
  json(join(work, 'accounts.json'), lab.state);
  await req('/Startup/Configuration', 'POST', { ServerName: lab.state.serverName, UICulture: 'en-US', MetadataCountryCode: 'US', PreferredMetadataLanguage: 'en' });
  await req('/Startup/User', 'POST', { Name: names.admin, Password: lab.state.passwords.admin });
  await req('/Startup/RemoteAccess', 'POST', { EnableRemoteAccess: false });
  for (const group of groups) {
    const q = new URLSearchParams({ name: 'P01 ' + group + ' Library', collectionType: 'movies', paths: join(work, 'media', group), refreshLibrary: 'false' });
    await req('/Library/VirtualFolders?' + q, 'POST', { LibraryOptions: { EnableInternetProviders: false, EnableRealtimeMonitor: false,
      EnableChapterImageExtraction: false, EnableTrickplayImageExtraction: false, EnableLUFSScan: false, SaveLocalMetadata: false,
      TypeOptions: [{ Type: 'Movie', MetadataFetchers: [], ImageFetchers: [] }] } });
  }
  await req('/Startup/Complete', 'POST');
  await as(lab, 'admin', async request => {
    const folders = await request('/Library/VirtualFolders');
    for (const role of ['a', 'b', 'empty']) {
      const u = await request('/Users/New', 'POST', { Name: names[role], Password: lab.state.passwords[role] });
      const access = role === 'a' ? ['Shared', 'Restricted'] : role === 'b' ? ['Shared'] : ['Empty'];
      const allowed = access.map(n => folders.find(f => f.Name === 'P01 ' + n + ' Library')?.ItemId);
      check(allowed.every(Boolean) && u.Id && !u.Policy.IsAdministrator, 'Unexpected seed policy or library');
      await request(`/Users/${u.Id}/Policy`, 'POST', { ...u.Policy, EnableAllFolders: false, EnabledFolders: allowed,
        EnableVideoPlaybackTranscoding: true, EnableAudioPlaybackTranscoding: true });
    }
    await request('/Library/Refresh', 'POST');
    for (let i = 0; i < 80; i++) {
      const rows = (await request('/Items?Recursive=true&IncludeItemTypes=Movie&Fields=MediaSources')).Items;
      if (rows.length === titles.length && titles.every(t => rows.some(row => row.Name === t && row.RunTimeTicks > 3_500_000_000))) return;
      await sleep(1000);
    }
    check(false, 'Lower scan did not produce the synthetic library');
  });
}

const movies = '/Items?Recursive=true&IncludeItemTypes=Movie';
const position = 1_020_000_000; // 102 seconds into a 360-second fixture.
async function sentinel(lab, set = false) {
  return as(lab, 'a', async req => {
    const [watched, progress] = titles;
    const rows = (await req(movies)).Items;
    const a = rows.find(x => x.Name === watched), b = rows.find(x => x.Name === progress);
    check(a?.Id && b?.Id, 'Sentinel items are not visible to their owner');
    if (set) {
      await req('/UserPlayedItems/' + a.Id, 'POST');
      await req('/Sessions/Playing', 'POST', { ItemId: b.Id, PositionTicks: 0, PlayMethod: 'DirectPlay', CanSeek: true });
      await req('/Sessions/Playing/Progress', 'POST', { ItemId: b.Id, PositionTicks: position, PlayMethod: 'DirectPlay', CanSeek: true });
      await req('/Sessions/Playing/Stopped', 'POST', { ItemId: b.Id, PositionTicks: position });
    } else {
      check(a.UserData?.Played === true && b.UserData?.Played === false && b.UserData?.PlaybackPositionTicks === position, 'Known lower watched/progress sentinel did not persist');
    }
  });
}

async function smoke(lab, work, web, useStock) {
  await lab.verify();
  const browser = await chromium.launch({ executablePath: process.env.P01_CHROMIUM ?? (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    env: { HOME: join(work, 'home'), TMPDIR: join(work, 'tmp'), XDG_CONFIG_HOME: join(work, 'home/config'), XDG_CACHE_HOME: join(work, 'home/cache'),
      PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8' },
    args: ['--disable-quic', '--disable-background-networking', '--proxy-server=http://127.0.0.1:0', '--proxy-bypass-list=127.0.0.1'] });
  try {
    const c = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US', viewport: { width: 1280, height: 800 } });
    await c.route('**/*', r => {
      if (new URL(r.request().url()).origin !== address) return r.abort('blockedbyclient');
      lab.own();
      return r.continue();
    });
    await c.routeWebSocket('**/*', ws => {
      if (new URL(ws.url()).host !== new URL(address).host) return ws.close();
      lab.own();
      ws.connectToServer();
    });
    const pg = await c.newPage();
    pg.setDefaultTimeout(12_000);
    const events = { pageErrors: 0, rejectedLocalScripts: 0, nonOkLocalScripts: 0, nonOkPublicInfo: 0 };
    pg.on('pageerror', () => events.pageErrors++);
    pg.on('requestfailed', r => { if (r.url().startsWith(address + '/') && r.resourceType() === 'script') events.rejectedLocalScripts++; });
    pg.on('response', r => {
      if (!r.ok() && r.url().startsWith(address + '/') && r.request().resourceType() === 'script') events.nonOkLocalScripts++;
      if (!r.ok() && r.url() === address + '/System/Info/Public') events.nonOkPublicInfo++;
    });
    const at = async (step, fn) => {
      try { return await fn(); } catch (e) {
        if (e.name !== 'TimeoutError') throw e;
        check(false, 'Lower browser timed out: ' + step);
      }
    };
    const page = await at('entry navigation', () => pg.goto(address + '/web/index.html', { waitUntil: 'domcontentloaded' }));
    check(page?.ok() && page.headers()['content-type']?.includes('text/html') && digest(await page.body()) === digest(readFileSync(join(web, 'index.html'))), 'Wrong web entry on lower server');
    await lab.verify();
    if (useStock) {
      const name = pg.locator('#txtManualName:visible');
      const users = pg.locator('#divUsers [data-userid]:visible');
      const manual = pg.locator('.btnManual:visible');
      try { await name.or(users).first().waitFor(); } catch {
        const route = new URL(pg.url()).hash.split('?')[0];
        check(false, 'Lower stock login UI did not appear (' + JSON.stringify({
          route: /^#!?\/[a-z/-]+$/i.test(route) ? route : '(other)', ...events,
        }) + ')');
      }
      if (!await name.isVisible()) await at('stock manual action', () => manual.click());
      await at('stock username field', () => name.fill(names.b));
      const password = pg.locator('#txtManualPassword:visible');
      await at('stock password field', () => password.fill(lab.state.passwords.b));
      const remember = pg.locator('.chkRememberLogin');
      if (await remember.isChecked()) await at('stock remember switch', () => pg.locator('label:has(.chkRememberLogin):visible').click());
      check(!await remember.isChecked(), 'Lower stock sign-in is not set to temporary mode');
      const submit = pg.locator('.manualLoginForm button[type="submit"]:visible');
      const [signedIn] = await Promise.all([
        pg.waitForResponse(r => new URL(r.url()).origin === address && /^\/users\/authenticatebyname$/i.test(new URL(r.url()).pathname) && r.request().method() === 'POST'),
        submit.click(),
      ]).catch(() => { check(false, 'Lower stock form did not complete authentication'); });
      check(signedIn.ok(), 'Lower stock credentials rejected');
      const auth = await signedIn.json();
      check(auth.User?.Name === names.b && auth.AccessToken && !auth.User?.Policy?.IsAdministrator, 'Wrong lower stock principal');
      try {
        try { await pg.locator('a[title="P01 Shared Library"]:visible').first().click(); }
        catch { check(false, 'Lower stock home did not show the shared library'); }
        for (const t of titles.slice(0, 3)) {
          try { await pg.locator(`#moviesPage a[title="${t}"]:visible`).first().waitFor(); }
          catch { check(false, 'Lower stock library did not show an expected fixture'); }
        }
        check(await pg.locator(`#moviesPage a[title="${titles[3]}"]`).count() === 0, 'Lower stock library exposed restricted fixture');
      } finally {
        await lab.request('/Sessions/Logout', 'POST', undefined, auth.AccessToken);
      }
    } else {
      check(await pg.locator('html').getAttribute('data-jelly-town-entry') === 'p06', 'Wrong candidate document');
      await login(pg, lab.state, 'b');
      const list = tid(pg, 'movie-list');
      for (const [i, t] of titles.slice(0, 3).entries()) {
        await list.getByText(t, { exact: true }).waitFor();
        if (i < 2) await tid(pg, 'pager-next').click();
      }
      check(!await tid(pg, 'pager-next').isEnabled() && !await tid(pg, 'official-dashboard').count(), 'Lower candidate exposed restricted data or action');
      await pg.locator('[data-testid^="movie-select-"]').first().click();
      await tid(pg, 'details').waitFor();
      await logout(pg);
    }
  } finally { await browser.close(); }
}

async function main() {
  process.umask(0o077);
  const args = process.argv.slice(2);
  const stable = args.length === 1 && args[0] === '--stable-path';
  check(process.getuid() !== 0 && (args.length === 0 || stable), 'Run as an unprivileged user with no arguments or --stable-path');
  const dir = requireLab();
  check(!sockets().length, 'Seed port is already occupied');
  const root = join(dir, stable ? 'p06-upgrade-stable' : 'p06-upgrade');
  try { mkdirSync(root, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  owned(root, 'dir');
  const handoff = join(root, 'handoff.json');
  check(!existsSync(handoff), 'A qualified seed handoff already exists');
  const work = owned(mkdtempSync(join(root, 'seed-')), 'dir');
  console.log('Private seed attempt:', work);
  let phase = 'Signed 12.2 package verification';
  let lab;
  try {
    const receipt = packages(dir, work);
    console.log('Signed 12.2 server and web packages verified and extracted without installation.');
    phase = 'Private fixture and config preparation';
    for (const n of ['config', 'data', 'home', 'tmp', 'cache', 'log', 'media']) mkdirSync(join(work, n));
    const network = readFileSync(new URL('../p01/lab/config/network.xml', import.meta.url), 'utf8')
      .replaceAll('18796', String(port)).replace(/^.*<string>::1<\/string>.*\n/m, '');
    write(join(work, 'config/network.xml'), network);
    fixtures(dir, work);
    const stock = join(work, 'package/usr/share/jellyfin/web');
    const candidate = candidateWeb(work, stock);
    process.env.TMPDIR = join(work, 'tmp');
    lab = server(dir, work);
    phase = '12.2 listener and fresh wizard qualification';
    const info = await lab.start(stock, true);
    console.log('Owned IPv4 loopback listener, 12.2.0 server, and incomplete wizard qualified.');
    phase = '12.2 synthetic setup and sentinel';
    await setup(lab, work, info);
    await sentinel(lab, true);
    await sentinel(lab);
    const baseline = await snapshot(lab);
    phase = '12.2 stock library smoke';
    await smoke(lab, work, stock, true);
    console.log('12.2 stock library smoke passed.');
    await lab.stop();
    phase = '12.2 root candidate smoke';
    await lab.start(candidate);
    let candidateVerified = false;
    try {
      await smoke(lab, work, candidate, false);
      candidateVerified = true;
      console.log('12.2 root candidate library, details, and logout smoke passed.');
    } catch (e) {
      console.log('12.2 root candidate smoke did not pass:', e.safe ? e.message : e.name === 'TimeoutError' ? 'timed out' : e.name);
    }
    phase = '12.2 semantic baseline and clean shutdown';
    await sentinel(lab);
    const before = await snapshot(lab);
    check(before.digest === baseline.digest, 'Lower web smoke changed the semantic baseline');
    await lab.stop();
    let stableHandoff = {};
    if (stable) {
      check(candidateVerified, 'Stable-path handoff requires the lower candidate smoke');
      phase = '12.2 stable-path offline backup';
      stableHandoff = { purpose: 'one-shot-forward-upgrade', offlineBackup: offlineBackup(work) };
      console.log('Verified offline config/data backup:', stableHandoff.offlineBackup.files, 'files.');
    }
    json(join(work, 'receipt.json'), { ...receipt, stockLibrary: true, candidateRoot: candidateVerified, cleanShutdown: true,
      sentinel: { role: 'a', watched: titles[0], progress: titles[1], positionTicks: position } });
    json(join(work, 'snapshot.json'), before);
    // Publish the completion marker only after successful shutdown and all seed checks.
    json(handoff, { version: fromVersion, seed: basename(work), baseline: before, stockVerified: true, candidateVerified,
      webPackageSha256: receipt.packages['jellyfin-web'].sha256, serverPackageSha256: receipt.packages['jellyfin-server'].sha256,
      ...stableHandoff });
    console.log('Qualified 12.2.0 seed stopped cleanly. Semantic BEFORE digest:', before.digest);
    console.log('Offline handoff:', work, '(config/, data/, media/, accounts.json, snapshot.json, receipt.json)');
  } catch (e) {
    console.error(`${phase} failed: ${e.safe ? e.message : e.name === 'TimeoutError' ? 'timed out' : e.code ?? e.name}`);
    process.exitCode = 1;
  } finally {
    try { await lab?.stop(); } catch { console.error('Lower server clean shutdown could not be confirmed.'); process.exitCode = 1; }
  }
}

await main().catch(e => { console.error(e.safe ? e.message : 'Seed initialization failed.'); process.exitCode = 1; });
