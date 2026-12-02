// Development-only guard. No configurable server URL: all writes require the owned loopback lab.
import { realpathSync, statSync, lstatSync, readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
export const origin = 'http://127.0.0.1:18796';
export const names = { a: 'P01 Reader A', b: 'P01 Reader B', empty: 'P01 Empty Reader', admin: 'P01 Lab Setup' };
export const titles = ['P01 Direct', 'P01 Encode', 'P01 No Poster', 'P01 Restricted'];
export function requireLab() {
  const dir = process.env.P01_LAB;
  if (!dir || realpathSync(dir) !== resolve(dir) || !/^jt-p01\.[\w-]+$/.test(basename(dir))) throw Error('Set P01_LAB to a private disposable lab directory.');
  const s = statSync(dir);
  if (!s.isDirectory() || s.uid !== process.getuid() || (s.mode & 0o077) || !relative(process.cwd(), dir).startsWith('..')) throw Error('Lab must be private, owned and outside the checkout.');
  return dir;
}
export function requireListener(dir) {
  const pid = Number(readFileSync(join(dir, 'server.pid'), 'utf8').trim());
  if (!Number.isSafeInteger(pid) || pid < 2 || statSync(`/proc/${pid}`).uid !== process.getuid()) throw Error('No owned server process.');
  const args = readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0');
  if (!args.some(a => a.startsWith(dir + '/') && /jellyfin/i.test(a)) || !args.some(a => a.startsWith(dir + '/'))) throw Error('Server not in disposable directory.');
  const sockets = new Set(readdirSync(`/proc/${pid}/fd`).flatMap(fd => {try {return [readlinkSync(`/proc/${pid}/fd/${fd}`)];} catch {return [];}}));
  const inodes = [];
  for (const table of ['tcp','tcp6']) for (const row of readFileSync(`/proc/net/${table}`, 'utf8').trim().split('\n').slice(1)) {
    const [,addr,,state,,,,,,inode] = row.trim().split(/\s+/);
    if (state === '0A' && addr.split(':')[1] === (18796).toString(16).toUpperCase()) {
      if (table !== 'tcp' || addr.split(':')[0] !== '0100007F') throw Error('Test port is not loopback-only.');
      inodes.push(inode);
    }
  }
  if (inodes.length !== 1 || !sockets.has(`socket:[${inodes[0]}]`)) throw Error('Test listener does not belong to the disposable process.');
}
export function readPrivate(dir, name) {
  const path = join(dir, name), s = lstatSync(path);
  if (!s.isFile() || s.uid !== process.getuid() || (s.mode & 0o077)) throw Error('Unsafe lab record.');
  return JSON.parse(readFileSync(path, 'utf8'));
}
const device = randomUUID();
export async function api(route, {method='GET', token, body} = {}) {
  const url = new URL(route, origin);
  if (!route.startsWith('/') || url.origin !== origin || url.username || url.password) throw Error('Unexpected lab destination.');
  const auth = `MediaBrowser Client="P01 Lab Control", Device="Temporary test fixture", DeviceId="${device}", Version="1"` + (token ? `, Token="${token}"` : '');
  const r = await fetch(url, {method, redirect:'error', signal:AbortSignal.timeout(20_000), headers:{Authorization:auth, ...(body !== undefined ? {'Content-Type':'application/json'} : {})}, body:body === undefined ? undefined : JSON.stringify(body)});
  if (!r.ok) throw Error(`Lab API ${method} ${url.pathname.replace(/[0-9a-f]{32,}/gi,':id')}: HTTP ${r.status}`);
  if (r.status===204 || !r.headers.get('content-type')?.includes('application/json')) return null;
  return r.json();
}
export async function verifyIdentity(dir, state) {
  requireListener(dir);
  const p = await api('/System/Info/Public');
  if (!p || !/^12\.4(?:\.0)?$/.test(p.Version) || p.Id !== state.serverId || p.ServerName !== state.serverName || !p.StartupWizardCompleted) throw Error('Disposable server identity mismatch.');
}
export async function controlLogin(state, role) {
  const r = await api('/Users/AuthenticateByName',{method:'POST',body:{Username:names[role],Pw:state.passwords[role]}});
  if (!r?.AccessToken || r.User?.Name!==names[role] || !!r.User?.Policy?.IsAdministrator!==(role==='admin')) throw Error('Unexpected test principal.');
  return r.AccessToken;
}
