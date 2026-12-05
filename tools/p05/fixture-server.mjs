// A private, same-origin static server and synthetic Jellyfin HTTP oracle. No app hooks.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, posix } from 'node:path';

export const entry = '/web/p05.html';
export const serverId = 'p05-studio';
export const movies = [
  { id: 'matinee-01', title: 'The Copper Ticket', art: true },
  { id: 'matinee-02', title: 'Night at the Rialto', art: false },
  { id: 'matinee-03', title: 'Paper Moon Parade', art: true },
];
export const sha256 = value => createHash('sha256').update(value).digest('hex');

// Original portrait art, authored for this fixture. The second row has no image tag or bytes.
const portrait = (background, line, paper, scene, typeset) => `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="480" viewBox="0 0 320 480">
<rect width="320" height="480" fill="${background}"/><path d="M16 16H304V464H16Z M23 23H297V457H23Z" stroke="${line}" fill="none" stroke-width="2"/>
<path d="M32 102h256 M32 364h256 M32 421h256" stroke="${line}" fill="none"/><g text-anchor="middle" fill="${paper}" font-family="sans-serif" font-weight="bold">
<text x="160" y="57" font-size="9" letter-spacing="4">LANTERN LANE PICTURES</text><text x="160" y="84" font-size="13" letter-spacing="3">A 2026 MATINEE</text>${typeset}<text x="160" y="442" font-size="9" letter-spacing="4">ORIGINAL EXHIBITION PRINT</text></g>${scene}</svg>`;
export const posterDesigns = {
  'matinee-01': portrait('#422119', '#e7a556', '#ffeccc', `<g transform="rotate(-21 160 238)"><path fill="#e7a556" d="M55 184H265v38a18 18 0 0 0 0 32v38H55v-38a18 18 0 0 0 0-32z"/><path fill="none" stroke="#422119" stroke-width="3" d="M67 196h186v16a30 30 0 0 0 0 52v16H67v-16a30 30 0 0 0 0-52z M112 191v95"/><path fill="#422119" d="m183 208 9 19 21 3-15 15 4 21-19-10-19 10 4-21-15-15 21-3z"/></g><path d="M46 138l29 30m170 126 29 30M39 314l46-36m150-68 46-36" stroke="#f6d6a6" fill="none" stroke-width="2"/>`, '<text x="160" y="385" font-size="13" letter-spacing="5">THE COPPER</text><text x="160" y="412" font-size="26" letter-spacing="4">TICKET</text>'),
  'matinee-03': portrait('#152944', '#8fc5c6', '#fcf0b5', `<circle cx="173" cy="208" r="77" fill="#fcf0b5"/><circle cx="202" cy="190" r="66" fill="#152944"/><path d="m112 335 72-91 85 91zm-70 0 57-70 55 70z" fill="#a95956"/><path d="M41 344h238m-216-34 30-35 32 35m43-25 16-22 18 22" fill="none" stroke="#fcf0b5" stroke-width="2"/><path d="M78 169v24m-12-12h24m155 43v20m-10-10h20m-18-98v16m-8-8h16" fill="none" stroke="#8fc5c6" stroke-width="2"/>`, '<text x="160" y="385" font-size="13" letter-spacing="5">PAPER MOON</text><text x="160" y="412" font-size="26" letter-spacing="4">PARADE</text>'),
};
const dto = m => ({ Id: m.id, Name: m.title, ProductionYear: 2026, Genres: ['Crime'],
  Overview: 'An original synthetic cinema listing for the Lantern Lane matinee.', RunTimeTicks: 3_600_000_000,
  UserData: { PlaybackPositionTicks: 0, Played: false }, ...(m.art ? { ImageTags: { Primary: `art-${m.id}` } } : {}) });

const mime = new Map([['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.woff2', 'font/woff2'], ['.svg', 'image/svg+xml'], ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'], ['.webp', 'image/webp'], ['.glb', 'model/gltf-binary']]);

export function barrier() {
  let open, reached;
  return { arrived: new Promise(resolve => { reached = resolve; }),
    done: new Promise(resolve => { open = resolve; }), open, reached, count: 0 };
}

export async function fixtureServer(directory, posters) {
  const assets = new Map();
  const inventory = [];
  for (const file of await readdir(directory, { withFileTypes: true, recursive: true })) {
    if (!file.isFile()) continue;
    const relative = join(file.parentPath, file.name).slice(directory.length + 1);
    if (!/^[\w./-]+$/.test(relative)) throw new Error('Unsupported build filename');
    const mimeType = mime.get(posix.extname(relative));
    if (!mimeType) continue;
    const bytes = await readFile(join(directory, relative));
    const three = /(?:^|\/)three-world[^/]*\.js$/.test(relative);
    // Check for renderer code even when a chunk accidentally loses its declared name.
    const rendererCode = relative.endsWith('.js') && /THREE\.WebGLRenderer|Error creating WebGL context/.test(bytes.toString());
    const record = { file: relative, bytes: bytes.length, sha256: sha256(bytes), three, rendererCode };
    assets.set(`/${relative}`, { bytes, mimeType, record });
    inventory.push(record);
  }
  if (!assets.has('/p05.html')) throw new Error('Missing dist/p05/p05.html');
  inventory.sort((a, b) => a.file.localeCompare(b.file));
  let controls, requests;
  function reset() {
    requests = [];
    controls = { playback: 200, stream: 415, chunk: null, poster: null, posterStatus: null };
    return { requests, controls };
  }
  reset();
  async function respond(req, res) {
    const { pathname: path, searchParams } = new URL(req.url, 'http://127.0.0.1');
    const asset = assets.get(path.replace(/^\/web(?=\/)/, ''));
    const method = req.method;
    const liveRequests = requests;
    const current = controls;
    function send(label, status, content, type = 'application/json', metadata = {}) {
      liveRequests.push({ method, label, status, ...metadata });
      if (res.destroyed) return;
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(Buffer.isBuffer(content) || typeof content === 'string' ? content : JSON.stringify(content));
    }
    async function pause(hold) {
      if (!hold) return;
      hold.count++;
      hold.reached();
      await hold.done;
    }
    if (method === 'GET' && asset && (!asset.record.file.endsWith('.html') || path === entry)) {
      if (asset.record.three) await pause(current.chunk);
      return send('build', 200, asset.bytes, asset.mimeType, { file: asset.record.file });
    }
    if (path === '/System/Info/Public' && method === 'GET') {
      return send('probe', 200, { Id: serverId, ServerName: 'P05 Synthetic Studio', Version: '12.4.0', ProductName: 'Jellyfin Server' });
    }
    if (path === '/Users/AuthenticateByName' && method === 'POST') {
      const buffers = [];
      for await (const chunk of req) buffers.push(chunk);
      const { Username } = JSON.parse(Buffer.concat(buffers));
      const restricted = Username === 'reader-b';
      return send('login', 200, { AccessToken: restricted ? 'fixture-token-b' : 'fixture-token-a', ServerId: serverId,
        User: { Name: restricted ? 'Reader B' : 'Reader A', Id: restricted ? 'fixture-b' : 'fixture-a' } });
    }
    const token = /\bToken="([^"]+)"/.exec(req.headers.authorization ?? '')?.[1] ?? searchParams.get('ApiKey');
    const restricted = token === 'fixture-token-b';
    if (token !== 'fixture-token-a' && !restricted) return send('unexpected-unauthenticated', 401, {});
    const eligible = restricted ? [movies[1]] : movies;
    if (path === '/Users/Me' && method === 'GET') {
      return send('current-user', 200, { Name: restricted ? 'Reader B' : 'Reader A', Id: restricted ? 'fixture-b' : 'fixture-a',
        ServerId: serverId, Policy: { IsAdministrator: false } });
    }
    if (path === '/Items' && method === 'GET') {
      const start = Number(searchParams.get('startIndex') ?? 0);
      const limit = Number(searchParams.get('limit') ?? eligible.length);
      return send('items', 200, { Items: eligible.slice(start, start + limit).map(dto), TotalRecordCount: eligible.length });
    }
    const route = /^\/(?:Items|Videos)\/(matinee-0[1-3])\/(Images\/Primary|PlaybackInfo|stream)$/.exec(path);
    if (route) {
      const [, id, action] = route;
      const movie = eligible.find(row => row.id === id);
      if (!movie) return send('unexpected-forbidden', 403, {}, 'application/json', { movie: id });
      if (action === 'Images/Primary' && method === 'GET') {
        if (current.poster?.id === id) await pause(current.poster);
        const status = current.posterStatus?.id === id ? current.posterStatus.status : movie.art ? 200 : 404;
        return send('poster', status, status === 200 ? posters[id] : '', status === 200 ? 'image/png' : 'text/plain', { movie: id });
      }
      if (action === 'PlaybackInfo' && method === 'POST') {
        if (current.playback !== 200) return send('playback-info', current.playback, {}, 'application/json', { movie: id });
        return send('playback-info', 200, { PlaySessionId: `fixture-session-${id}`, MediaSources: [{
          Id: `fixture-source-${id}`, Container: 'mp4', Protocol: 'File', SupportsDirectPlay: true, RunTimeTicks: 3_600_000_000,
          MediaStreams: [{ Index: 0, Type: 'Video', Codec: 'h264' }, { Index: 1, Type: 'Audio', Codec: 'aac' }],
        }] }, 'application/json', { movie: id });
      }
      // No media bytes. This deliberately checks a failed native request, not decode or time advancement.
      if (action === 'stream' && method === 'GET') return send('stream-unavailable', current.stream, '', 'text/plain', { movie: id });
    }
    if (method === 'POST') {
      const endpoint = { '/Sessions/Logout': 'logout', '/Sessions/Playing': 'playing',
        '/Sessions/Playing/Progress': 'progress', '/Sessions/Playing/Stopped': 'stopped' }[path];
      if (endpoint) return send(endpoint, 204, '');
    }
    return send('unexpected', 404, {});
  }
  const server = createServer((req, res) => {
    void respond(req, res).catch(() => {
      requests.push({ method: req.method, label: 'server-error', status: 500 });
      if (!res.headersSent) res.writeHead(500);
      if (!res.destroyed) res.end();
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { address, port } = server.address();
  if (address !== '127.0.0.1') throw new Error('Fixture server is not loopback');
  async function close() {
    for (const gate of [controls.chunk, controls.poster]) gate?.open();
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    return !server.listening && server.address() === null;
  }
  return { origin: `http://127.0.0.1:${port}`, inventory, reset, close };
}
