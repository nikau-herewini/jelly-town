// Development only. Private copy of the stopped synthetic P01 lab, fixed loopback listeners.
import {
  closeSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { requireLab, readPrivate } from '../p01/lab-guard.mjs';
import { stateInventory } from './offline-backup.mjs';
export const backend = 'http://127.0.0.1:18798',
  proxy = 'http://127.0.0.1:18799';
const nginxDeb = 'nginx_1.22.1-9+deb12u9_amd64.deb',
  nginxHash = '4e7b52f8b31f26d77ffb5c427c41e36223e81b047242ecfa8dc1d7f939734885';
const checksum = (x) => createHash('sha256').update(x).digest('hex');
function listeners(port) {
  return ['tcp', 'tcp6'].flatMap((table) =>
    readFileSync('/proc/net/' + table, 'utf8')
      .trim()
      .split('\n')
      .slice(1)
      .map((l) => l.trim().split(/\s+/))
      .filter((r) => r[3] === '0A' && parseInt(r[1].split(':')[1], 16) === port)
      .map((r) => [table, r[1].split(':')[0], r[9]]),
  );
}
function owns(proc, exe, port) {
  if (!proc?.pid || proc.exitCode !== null || proc.signalCode !== null)
    throw Error('Lab child is not running');
  const p = '/proc/' + proc.pid;
  if (statSync(p).uid !== process.getuid() || readlinkSync(p + '/exe') !== realpathSync(exe))
    throw Error('Unexpected lab executable');
  const l = listeners(port);
  if (l.length !== 1 || l[0][0] !== 'tcp' || l[0][1] !== '0100007F')
    throw Error('Lab listener not uniquely IPv4 loopback');
  const sockets = readdirSync(p + '/fd').map((f) => {
    try {
      return readlinkSync(p + '/fd/' + f);
    } catch {
      return '';
    }
  });
  if (!sockets.includes('socket:[' + l[0][2] + ']')) throw Error('Lab process does not own listener');
}
function spawnPrivate(exe, args, options, log) {
  const fd = openSync(log, 'a', 0o600);
  try {
    const p = spawn(exe, args, { ...options, stdio: ['ignore', fd, fd] });
    p.on('error', () => {});
    return p;
  } finally {
    closeSync(fd);
  }
}
async function stop(proc) {
  if (!proc?.pid || proc.exitCode !== null || proc.signalCode !== null) return;
  const exited = new Promise((r) => proc.once('exit', r));
  proc.kill('SIGTERM');
  await Promise.race([
    exited,
    sleep(20_000, null, { ref: false }).then(() => {
      throw Error('Lab process did not stop');
    }),
  ]);
}
function ownerOnly(path) {
  const s = statSync(path);
  return (
    realpathSync(path) === path && s.isDirectory() && s.uid === process.getuid() && !(s.mode & 0o077)
  );
}
export function prepare(upgrade = false, stable = false) {
  if (stable && !upgrade) throw Error('Stable data paths require a one-shot upgrade seed');
  process.umask(0o077);
  const dir = requireLab();
  let seed = dir,
    handoff;
  if (upgrade) {
    const lower = join(dir, stable ? 'p06-upgrade-stable' : 'p06-upgrade');
    if (!ownerOnly(lower) || listeners(18802).length)
      throw Error('Lower-version experiment must be private and offline');
    handoff = readPrivate(lower, 'handoff.json');
    if (
      handoff.version !== '12.2.0' ||
      !/^seed-[A-Za-z0-9]+$/.test(handoff.seed) ||
      handoff.webPackageSha256 !== 'f34f8a1520fc0a112e249931596bb6d7d24a1a183ad6eee9189e7df60da3f976' ||
      handoff.serverPackageSha256 !==
        'efc5c695b739b6db2f9cfb26f4ba34ac21de001935bbe7ef234f6c402688a7ff' ||
      handoff.stockVerified !== true ||
      !/^[a-f\d]{64}$/.test(handoff.baseline?.digest)
    )
      throw Error('Unqualified upgrade baseline');
    seed = join(lower, handoff.seed);
    if (
      !ownerOnly(seed) ||
      ['config', 'data'].some((n) => realpathSync(join(seed, n)) !== join(seed, n))
    )
      throw Error('Unsafe upgrade seed');
  }
  const verifyBackup = () => {
    if (!stable) return;
    const backup = stateInventory(join(seed, 'backup12.2'));
    if (
      handoff.purpose !== 'one-shot-forward-upgrade' ||
      backup.sha256 !== handoff.offlineBackup?.sha256 ||
      backup.files !== handoff.offlineBackup?.files ||
      !backup.files
    )
      throw Error('Unqualified offline backup');
    return backup;
  };
  const marker = join(seed, 'forward-12.4.started');
  if (stable && existsSync(marker))
    throw Error('Stable seed was already used; never downgrade or rerun on it');
  if (stable && verifyBackup().sha256 !== stateInventory(seed).sha256)
    throw Error('Seed differs from its offline backup');
  const state = readPrivate(seed, 'accounts.json');
  if (existsSync(join(dir, 'server.pid')) || listeners(18796).length)
    throw Error('Stop the P01 lab before copying its database');
  for (const port of [18798, 18799, 18995])
    if (listeners(port).length) throw Error('P06 loopback port already in use');
  const root = join(dir, 'p06-runtime');
  mkdirSync(root, { mode: 0o700, recursive: true });
  if (realpathSync(root) !== root || statSync(root).mode & 0o077)
    throw Error('Unexpected P06 private runtime');
  // Each invocation gets its own server data; the original P01 database/config are never opened by this server.
  const work = mkdtempSync(join(root, 'run-'));
  const serverState = stable ? seed : work;
  if (!stable)
    for (const n of ['config', 'data']) cpSync(join(seed, n), join(work, n), { recursive: true });
  for (const n of ['home', 'tmp', 'cache', 'log', 'nginx-tmp']) mkdirSync(join(work, n));
  const deb = join(root, nginxDeb);
  if (!existsSync(deb))
    execFileSync('curl', [
      '--fail',
      '--silent',
      '--show-error',
      '--location',
      '--proto',
      '=https',
      '--proto-redir',
      '=https',
      '--max-time',
      '100',
      '-o',
      deb,
      'https://deb.debian.org/debian/pool/main/n/nginx/' + nginxDeb,
    ]);
  if (checksum(readFileSync(deb)) !== nginxHash) throw Error('nginx package digest mismatch');
  const binaries = join(work, 'proxy-package');
  execFileSync('dpkg-deb', ['-x', deb, binaries]);
  const nginx = join(binaries, 'usr/sbin/nginx'),
    jf = join(dir, 'sysroot/usr/lib/jellyfin/bin/jellyfin'),
    ffmpeg = join(dir, 'sysroot/usr/lib/jellyfin-ffmpeg/ffmpeg');
  const env = {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    LANG: 'C.UTF-8',
    HOME: join(work, 'home'),
    TMPDIR: join(work, 'tmp'),
    DOTNET_BUNDLE_EXTRACT_BASE_DIR: join(work, 'tmp/.net'),
    http_proxy: 'http://127.0.0.1:18995',
    https_proxy: 'http://127.0.0.1:18995',
    no_proxy: '127.0.0.1',
    LD_LIBRARY_PATH:
      join(dir, 'sysroot/usr/lib/jellyfin-ffmpeg/lib') +
      ':' +
      join(dir, 'sysroot/usr/lib/x86_64-linux-gnu'),
  };
  const child = {};
  let mode,
    claimed = false;
  const address = () => (mode === 'prefix' ? proxy + '/family' : backend);
  async function shutdown() {
    try {
      await stop(child.proxy);
    } finally {
      await stop(child.server);
    }
    delete child.proxy;
    delete child.server;
  }
  function own() {
    owns(child.server, jf, 18798);
    if (mode === 'prefix') owns(child.proxy, nginx, 18799);
  }
  async function verify() {
    own();
    const r = await fetch(address() + '/System/Info/Public', {
      redirect: 'error',
      signal: AbortSignal.timeout(2500),
    });
    if (!r.ok || !r.headers.get('content-type')?.includes('application/json'))
      throw Error('Public system info unavailable');
    const x = await r.json();
    if (
      x.Id !== state.serverId ||
      x.ServerName !== state.serverName ||
      x.Version !== '12.4.0' ||
      x.StartupWizardCompleted !== true
    )
      throw Error('Unexpected test installation');
  }
  async function serve(path, profile) {
    if (child.server || !['root', 'prefix'].includes(profile)) throw Error('Invalid server transition');
    const web = realpathSync(path);
    if (!web.startsWith(dir + '/') || web.includes('/sysroot/') || !existsSync(join(web, 'index.html')))
      throw Error('Refuse unqualified web tree');
    mode = profile;
    const template = readFileSync('tools/p01/lab/config/network.xml', 'utf8')
      .replaceAll('18796', '18798')
      .replace('<BaseUrl />', mode === 'prefix' ? '<BaseUrl>/family</BaseUrl>' : '<BaseUrl />');
    if (listeners(18798).length || listeners(18799).length) throw Error('Test port occupied');
    if (stable && !claimed) {
      if (listeners(18802).length || stateInventory(seed).sha256 !== verifyBackup().sha256)
        throw Error('Stable seed is not offline and unchanged');
      writeFileSync(
        marker,
        'Forward migration to 12.4.0; never open this state with the older binary.\n',
        { flag: 'wx', mode: 0o600 },
      );
      claimed = true;
    }
    writeFileSync(join(serverState, 'config/network.xml'), template);
    child.server = spawnPrivate(
      jf,
      [
        '--datadir',
        join(serverState, 'data'),
        '--configdir',
        join(serverState, 'config'),
        '--cachedir',
        join(work, 'cache'),
        '--logdir',
        join(work, 'log'),
        '--webdir',
        web,
        '--ffmpeg',
        ffmpeg,
        '--service',
      ],
      { cwd: work, env },
      join(work, 'log/server-private.log'),
    );
    if (mode === 'prefix') {
      const conf = [
        'daemon off;',
        'master_process off;',
        `pid ${work}/nginx.pid;`,
        'error_log /dev/null;',
        'events { worker_connections 256; }',
        `http { access_log off; client_body_temp_path ${work}/nginx-tmp/body; proxy_temp_path ${work}/nginx-tmp/proxy; fastcgi_temp_path ${work}/nginx-tmp/fastcgi; uwsgi_temp_path ${work}/nginx-tmp/uwsgi; scgi_temp_path ${work}/nginx-tmp/scgi;`,
        'map $http_upgrade $connection_upgrade { default upgrade; "" close; }',
        'server { listen 127.0.0.1:18799; server_name 127.0.0.1;',
        'location /family/ { proxy_pass http://127.0.0.1:18798; proxy_http_version 1.1; proxy_set_header Host $http_host; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection $connection_upgrade; proxy_set_header X-Forwarded-Proto http; proxy_buffering off; }',
        'location / { return 404; } } }',
      ].join('\n');
      writeFileSync(join(work, 'nginx.conf'), conf);
      child.proxy = spawnPrivate(
        nginx,
        ['-p', work + '/', '-c', join(work, 'nginx.conf')],
        { cwd: work, env: { HOME: env.HOME, PATH: env.PATH } },
        join(work, 'log/nginx-private.log'),
      );
    }
    for (let i = 0; i < 120; i++) {
      try {
        await verify();
        return address();
      } catch {
        if (child.server.exitCode !== null || child.proxy?.exitCode != null) break;
        await sleep(200);
      }
    }
    await shutdown();
    throw Error('Failed to qualify isolated deployment listener and public JSON');
  }
  return { dir, work, state, address, serve, verify, shutdown, handoff, verifyBackup };
}
