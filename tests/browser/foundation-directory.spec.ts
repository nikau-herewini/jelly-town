import { expect, test, type Page, type Route } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const output = fileURLToPath(new URL('../../dist/client/', import.meta.url));
const prefix = '/directory-fixture';
const entry = `${prefix}/web/index.html`;
const serverId = 'directory-fixture-server';
const readers = {
  a: { id: 'reader-a', name: 'First reader', token: 'directory-a' },
  b: { id: 'reader-b', name: 'Second reader', token: 'directory-b' },
} as const;
type Reader = (typeof readers)[keyof typeof readers];
type Row = { Id?: string; Name: string; Genres?: string[]; Overview?: string; ImageTags?: { Primary: string } };
type ItemsRequest = { reader: Reader; start: number; limit: number };
type ArtRequest = { reader: Reader; id: string; tag: string };
type PageReply = { items: Row[]; total: number } | 401 | 403 | 'outage';
type ArtReply = { width: number } | 401 | 403 | 'outage' | 'unreadable';

function film(id: string, name: string, tag?: string, genres?: string[]): Row {
  return { Id: id, Name: name, Genres: genres, Overview: `Synopsis: ${name}`, ImageTags: tag ? { Primary: tag } : undefined };
}

function gate() {
  let open!: () => void;
  const held = new Promise<void>(resolve => { open = resolve; });
  return { held, open };
}

async function fixture(page: Page, origin: string, handlers: {
  items: (q: ItemsRequest) => PageReply | Promise<PageReply>;
  poster?: (q: ArtRequest) => ArtReply | Promise<ArtReply>;
}) {
  const assets = new Set(readdirSync(join(output, 'client-assets')).map(file => `client-assets/${file}`));
  const unexpected: string[] = [];
  const errors: string[] = [];
  const verified: string[] = [];
  const logout: string[] = [];
  const pages: ItemsRequest[] = [];
  const artwork: ArtRequest[] = [];
  const issuedTags = new Map<string, string>();
  let activeArt = 0, peakArt = 0;
  const fail = (route: Route, status: 401 | 403 | 'outage') => status === 'outage'
    ? route.abort('failed') : route.fulfill({ status, json: { error: 'Fixture denial' } });
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), method = request.method();
    const auth = request.headers().authorization ?? '';
    const reject = () => { unexpected.push(`${method} ${url.origin}${url.pathname}`); return route.abort(); };
    if (url.origin !== origin || !url.pathname.startsWith(`${prefix}/`)) return reject();
    if (url.pathname.startsWith(`${prefix}/web/`)) {
      if (method !== 'GET' || url.search || auth) return reject();
      const file = url.pathname.slice(`${prefix}/web/`.length);
      return file === 'index.html' || assets.has(file) ? route.fulfill({ path: join(output, file) }) : reject();
    }
    const path = url.pathname.slice(prefix.length);
    if (path === '/System/Info/Public' && method === 'GET' && auth.includes('Token=""')) {
      return route.fulfill({ json: { Id: serverId, ProductName: 'Jellyfin Server' } });
    }
    if (path === '/Users/AuthenticateByName' && method === 'POST' && auth.includes('Token=""')) {
      const body = request.postDataJSON();
      const reader = Object.values(readers).find(r => r.name === body.Username);
      if (!reader || body.Pw !== 'fixture-password') return reject();
      return route.fulfill({ json: { AccessToken: reader.token, ServerId: serverId } });
    }
    const reader = Object.values(readers).find(r => auth.includes(`Token="${r.token}"`));
    if (!reader || url.searchParams.has('ApiKey')) return reject();
    if (path === '/Users/Me' && method === 'GET') {
      verified.push(reader.id);
      return route.fulfill({ json: { Id: reader.id, Name: reader.name, ServerId: serverId, Policy: { IsAdministrator: false } } });
    }
    if (!verified.includes(reader.id)) return reject();
    if (path === '/Sessions/Logout' && method === 'POST') {
      logout.push(reader.id);
      return route.fulfill({ status: 204 });
    }
    if (path === '/Items' && method === 'GET' && url.searchParams.get('userId') === reader.id &&
        url.searchParams.has('startIndex') && url.searchParams.get('limit') === '24') {
      const q = { reader, start: Number(url.searchParams.get('startIndex')), limit: 24 };
      pages.push(q);
      const result = await handlers.items(q);
      if (typeof result !== 'object') return fail(route, result);
      for (const row of result.items) {
        if (row.Id && row.ImageTags) issuedTags.set(`${reader.id}/${row.Id}`, row.ImageTags.Primary);
      }
      return route.fulfill({ json: { Items: result.items, TotalRecordCount: result.total } });
    }
    const poster = /^\/Items\/([^/]+)\/Images\/Primary$/.exec(path);
    const tag = url.searchParams.get('tag');
    if (poster && method === 'GET' && tag && issuedTags.get(`${reader.id}/${poster[1]}`) === tag) {
      const q = { reader, id: poster[1], tag };
      artwork.push(q);
      activeArt++;
      peakArt = Math.max(peakArt, activeArt);
      try {
        const result = await handlers.poster?.(q) ?? { width: 16 };
        if (result === 'unreadable') return await route.fulfill({ contentType: 'image/png', body: 'Not an image' });
        if (typeof result !== 'object') return await fail(route, result);
        const { width } = result;
        return await route.fulfill({ contentType: 'image/svg+xml',
          body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="1"><rect width="${width}" height="1" fill="blue"/></svg>` });
      } finally { activeArt--; }
    }
    return reject();
  });
  return { verified, logout, pages, artwork, active: () => activeArt, peak: () => peakArt,
    audit() { expect(unexpected).toEqual([]); expect(errors).toEqual([]); } };
}

async function signIn(page: Page, reader: Reader = readers.a) {
  await page.getByRole('textbox', { name: 'Username' }).fill(reader.name);
  await page.getByLabel('Password', { exact: true }).fill('fixture-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByTestId('account-name')).toHaveText(`Signed in as ${reader.name}`);
  await expect(page.getByRole('heading', { name: 'Movie directory' })).toBeVisible();
}
const rows = (page: Page) => page.getByRole('region', { name: 'Movies' }).getByRole('listitem');
const titles = (page: Page) => rows(page).getByRole('heading');
const next = (page: Page) => page.getByRole('button', { name: 'Next page' });
const previous = (page: Page) => page.getByRole('button', { name: 'Previous page' });
const filter = (page: Page) => page.getByRole('searchbox', { name: 'Filter this page by title or genre', exact: true });
async function expectPoster(page: Page, title: string, width: number) {
  const img = page.getByRole('img', { name: `Poster for ${title}`, exact: true });
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(width);
}

test('shows 24 of 33 movies without the old 8-film cap and holds at most four poster requests', async ({ page, baseURL }) => {
  const programme = Array.from({ length: 33 }, (_, i) => film(`film-${i + 1}`, `Programme film ${i + 1}`, `tag-${i + 1}`));
  const releaseAll = gate();
  const releaseFirst = gate();
  const mock = await fixture(page, baseURL!, {
    items: ({ start, limit }) => ({ items: programme.slice(start, start + limit), total: programme.length }),
    async poster({ id }) {
      await (id === 'film-1' ? releaseFirst.held : releaseAll.held);
      return { width: 16 };
    },
  });
  try {
    await page.goto(entry);
    await signIn(page);
    await expect(titles(page)).toHaveText(programme.slice(0, 24).map(row => row.Name));
    await expect(page.getByTestId('pager-status')).toHaveText('Rows 1-24 of 33');
    await expect(page.getByRole('button', { name: 'Details for Programme film 24', exact: true })).toBeVisible();
    await expect.poll(mock.active).toBe(4);
    expect(mock.artwork.map(request => request.id).sort()).toEqual(['film-1', 'film-2', 'film-3', 'film-4']);
    await expect(page.getByTestId('poster-loading')).toHaveCount(24);
    releaseFirst.open();
    // One completion permits one new request while the other three remain held.
    await expectPoster(page, 'Programme film 1', 16);
    await expect.poll(() => mock.artwork.length).toBe(5);
    expect(mock.artwork[4].id).toBe('film-5');
    expect(mock.active()).toBe(4);
    expect(mock.peak()).toBe(4);
    releaseAll.open();
    await expect(page.getByTestId('poster')).toHaveCount(24);
    await next(page).click();
    await expect(titles(page)).toHaveText(programme.slice(24).map(row => row.Name));
    await expect(page.getByTestId('pager-status')).toHaveText('Rows 25-33 of 33');
    await expect(next(page)).toBeDisabled();
    await expect(page.getByTestId('poster')).toHaveCount(9);
    expect(mock.peak()).toBe(4);
    expect(mock.pages.map(q => q.start)).toEqual([0, 24]);
    expect(mock.artwork.map(q => q.id).sort()).toEqual(programme.map(row => row.Id).sort());
    mock.audit();
  } finally { releaseFirst.open(); releaseAll.open(); }
});

test('pages by raw offsets, deduplicates IDs, refreshes tags and resets changed membership', async ({ page, baseURL }) => {
  const older = film('overlap', 'Original overlap', 'old', ['Noir']);
  const newer = film('overlap', 'Revised overlap', 'revised', ['Noir']);
  const twin = film('twin', 'Twin final', 'final', ['Comedy']);
  const fresh = film('fresh', 'Newly permitted film');
  const restart = gate();
  let visitedSecond = false, changed = false;
  const mock = await fixture(page, baseURL!, {
    async items({ start }) {
      if (start === 0 && changed) {
        await restart.held;
        return { items: [fresh], total: 1 };
      }
      if (start === 0) return { items: [visitedSecond ? newer : older,
        film('twin', 'Twin original', 'superseded'), twin, { Name: 'Unusable row' }], total: 8 };
      if (start === 4) {
        visitedSecond = true;
        return { items: [newer, film(changed ? 'inserted' : 'other', changed ? 'Inserted film' : 'Second page film'),
          film('last-second', 'Another permitted film', undefined, ['Comedy'])], total: 8 };
      }
      if (start === 7) return { items: [film('last', 'Last short page')], total: 8 };
      throw new Error(`Wrong consumed offset: ${start}`);
    },
    poster: ({ tag }) => ({ width: tag === 'revised' ? 22 : 11 }),
  });
  try {
    await page.goto(entry);
    await signIn(page);
    await expect(titles(page)).toHaveText(['Original overlap', 'Twin final']);
    await expectPoster(page, 'Original overlap', 11);
    await expectPoster(page, 'Twin final', 11);
    await expect(page.getByTestId('pager-status')).toHaveText('Rows 1-4 of 8');
    await expect(filter(page)).toBeVisible();
    await next(page).click();
    await expect(titles(page)).toHaveText(['Second page film', 'Another permitted film']);
    await expect(page.getByTestId('pager-status')).toHaveText('Rows 5-7 of 8');
    await filter(page).fill('comedy');
    await expect(titles(page)).toHaveText(['Another permitted film']);
    await filter(page).fill('Noir');
    await expect(page.getByTestId('search-empty')).toHaveText('No matches for "Noir".');
    await expect(rows(page)).toHaveCount(0);
    await filter(page).clear();
    await previous(page).click();
    await expect(titles(page)).toHaveText(['Revised overlap', 'Twin final']);
    await expectPoster(page, 'Revised overlap', 22);
    expect(mock.artwork.filter(q => q.id === 'overlap').map(q => q.tag)).toEqual(['old', 'revised']);
    expect(mock.artwork.filter(q => q.id === 'twin').every(q => q.tag === 'final')).toBe(true);
    await next(page).click();
    await expect(titles(page)).toHaveText(['Second page film', 'Another permitted film']);
    await next(page).click();
    await expect(titles(page)).toHaveText(['Last short page']);
    await expect(next(page)).toBeDisabled();

    changed = true; // Same server total; only membership of the previously visited page changes.
    await previous(page).click();
    await expect.poll(() => mock.pages.map(q => q.start)).toEqual([0, 4, 0, 4, 7, 4, 0]);
    await expect(page.getByTestId('notice')).toHaveText('The library changed. Showing a fresh directory.');
    await expect(page.getByTestId('loading')).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    restart.open();
    await expect(titles(page)).toHaveText(['Newly permitted film']);
    await expect(page.getByTestId('pager-status')).toHaveText('Rows 1-1 of 1');
    await expect(next(page)).toBeDisabled();
    await expect(previous(page)).toBeDisabled();
    expect(mock.pages.map(q => q.start)).toEqual([0, 4, 0, 4, 7, 4, 0]);
    mock.audit();
  } finally { restart.open(); }
});

for (const failure of [401, 403, 'outage'] as const) {
  test(`catalogue ${failure} revokes old rows and shows the right recovery`, async ({ page, baseURL }) => {
    let remaining = false;
    const mock = await fixture(page, baseURL!, {
      items: ({ start }) => start === 1 ? failure : remaining ? { items: [], total: 0 }
        : { items: [film('before', 'Previously permitted')], total: 2 },
    });
    await page.goto(entry);
    await signIn(page);
    await expect(titles(page)).toHaveText(['Previously permitted']);
    await next(page).click();
    if (failure === 401) {
      await expect(page.getByRole('alert')).toHaveText('Session expired. Please sign in again.');
      await expect(page.getByRole('textbox', { name: 'Username' })).toBeEnabled();
      await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeDisabled();
      await expect(page.getByTestId('account-name')).toHaveCount(0);
      expect(mock.pages.map(q => q.start)).toEqual([0, 1]);
    } else {
      await expect(page.getByRole('alert')).toContainText(failure === 403 ? 'Access denied for this library or operation.' : 'Cannot reach the server.');
      await expect(page.getByTestId('account-name')).toHaveText('Signed in as First reader');
      await expect(page.getByTestId('movie-list')).toHaveCount(0);
      remaining = true;
      await page.getByRole('button', { name: 'Retry', exact: true }).click();
      await expect(page.getByTestId('empty')).toHaveText('No movies available in this library.');
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(next(page)).toBeDisabled();
      await expect(previous(page)).toBeDisabled();
      expect(mock.pages.map(q => q.start)).toEqual([0, 1, 0]);
    }
    await expect(page.getByText('Previously permitted', { exact: true })).toHaveCount(0);
    expect(mock.logout).toEqual([]);
    mock.audit();
  });
}

test('poster denial removes only that item, while an art outage preserves the movie', async ({ page, baseURL }) => {
  const denied = film('denied', 'No longer permitted', 'deny');
  const mock = await fixture(page, baseURL!, {
    items: ({ start }) => ({ items: start === 0
      ? [denied, film('outage', 'Movie without art', 'unreachable'), film('permitted', 'Still permitted', 'good')]
      : [denied, film('later', 'Another permitted movie')], total: 5 }),
    poster: ({ id }) => id === 'denied' ? 403 : id === 'outage' ? 'outage' : { width: 17 },
  });
  await page.goto(entry);
  await signIn(page);
  await expect(page.getByTestId('notice')).toHaveText('Removed a movie because access was denied.');
  await expect(titles(page)).toHaveText(['Movie without art', 'Still permitted']);
  await expect(page.getByRole('img', { name: 'Poster unavailable for Movie without art' })).toBeVisible();
  await expectPoster(page, 'Still permitted', 17);
  await filter(page).fill('No longer permitted');
  await expect(page.getByTestId('search-empty')).toBeVisible();
  await filter(page).clear();
  await next(page).click();
  await expect(titles(page)).toHaveText(['Another permitted movie']);
  await expect(page.getByTestId('pager-status')).toHaveText('Rows 4-5 of 5');
  expect(mock.pages.map(q => q.start)).toEqual([0, 3]);
  expect(mock.artwork.filter(q => q.id === 'denied')).toHaveLength(1);
  expect(mock.logout).toEqual([]);
  mock.audit();
});

test('unreadable art does not block keyboard selection or focus return', async ({ page, baseURL }) => {
  const mock = await fixture(page, baseURL!, {
    items: () => ({ items: [film('a', 'First film'), film('b', 'Second film', 'broken')], total: 2 }),
    poster: () => 'unreadable',
  });
  await page.goto(entry); await signIn(page);
  await expect(page.getByRole('img', { name: 'Poster unavailable for Second film' })).toBeVisible();
  const button = page.getByRole('button', { name: 'Details for Second film' });
  await button.focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Second film' })).toBeFocused();
  await expect(page.getByTestId('play')).toBeEnabled();
  await page.goBack(); await expect(button).toBeFocused();
  mock.audit();
});

interface LateTrace { aborted: string[]; read: { kind: string; status: number }[] }
type RaceWindow = Window & { lateTrace?: LateTrace };

// Hold the actual HTTP routes. This narrow shim models a transport that still
// delivers old data after cancellation. Record abort and wait for the client to
// consume each real response body, not just for Playwright to release the route.
async function observeLateTransport(page: Page) {
  await page.addInitScript(({ prefix, token }) => {
    const trace: LateTrace = { aborted: [], read: [] };
    (window as RaceWindow).lateTrace = trace;
    const fetchNative = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (!(input instanceof Request) || !input.headers.get('Authorization')?.includes(`Token="${token}"`)) {
        return fetchNative(input, init);
      }
      const url = new URL(input.url);
      const isPage = url.pathname === `${prefix}/Items` && url.searchParams.get('startIndex') === '2';
      const isArt = url.pathname === `${prefix}/Items/shared/Images/Primary`;
      if (!isPage && !isArt) return fetchNative(input, init);
      const kind = isPage ? 'page' : 'art';
      input.signal.addEventListener('abort', () => trace.aborted.push(kind), { once: true });
      const signal = new AbortController().signal;
      const reply = await fetchNative(new Request(input, { signal }), { ...init, signal });
      const bodyRead = () => setTimeout(() => trace.read.push({ kind, status: reply.status }), 0);
      if (isPage) {
        const text = await reply.text();
        reply.text = async () => { bodyRead(); return text; };
      } else {
        const blob = await reply.blob();
        reply.blob = async () => { bodyRead(); return blob; };
      }
      return reply;
    };
  }, { prefix, token: readers.a.token });
}

for (const outcome of ['success', 'failure'] as const) {
  test(`late old-account page and art ${outcome} cannot affect a new verified account`, async ({ page, baseURL }) => {
    const oldPage = gate(), oldArt = gate(), newArt = gate();
    await observeLateTransport(page);
    const mock = await fixture(page, baseURL!, {
      async items({ reader, start }) {
        if (reader === readers.b) return { items: [film('shared', 'Replacement title', 'same-tag')], total: 1 };
        if (start === 0) return { items: [film('shared', 'Old title', 'same-tag'), film('old-only', 'Old private movie')], total: 3 };
        await oldPage.held;
        return outcome === 'failure' ? 401 : { items: [film('late-private', 'Late private movie')], total: 3 };
      },
      async poster({ reader }) {
        if (reader === readers.b) { await newArt.held; return { width: 23 }; }
        await oldArt.held;
        return outcome === 'failure' ? 403 : { width: 13 };
      },
    });
    try {
      await page.goto(entry);
      await signIn(page);
      await expect(titles(page)).toHaveText(['Old title', 'Old private movie']);
      await expect.poll(() => mock.artwork.map(q => [q.reader.id, q.id, q.tag])).toEqual([['reader-a', 'shared', 'same-tag']]);
      await next(page).click();
      await expect.poll(() => mock.pages.map(q => [q.reader.id, q.start])).toEqual([['reader-a', 0], ['reader-a', 2]]);
      await expect(page.getByTestId('loading')).toBeVisible();
      await page.getByRole('button', { name: 'Sign out', exact: true }).click();
      await expect(page.getByText('Old private movie', { exact: true })).toHaveCount(0);
      await expect.poll(() => mock.logout).toEqual(['reader-a']);
      await expect.poll(() => page.evaluate(() => [...(window as RaceWindow).lateTrace!.aborted].sort())).toEqual(['art', 'page']);
      await signIn(page, readers.b);
      await expect(titles(page)).toHaveText(['Replacement title']);
      await expect.poll(() => mock.artwork.map(q => [q.reader.id, q.id, q.tag])).toEqual([
        ['reader-a', 'shared', 'same-tag'], ['reader-b', 'shared', 'same-tag'],
      ]);
      expect(mock.verified).toEqual(['reader-a', 'reader-b']);

      oldPage.open(); oldArt.open();
      await expect.poll(() => page.evaluate(() => [...(window as RaceWindow).lateTrace!.read].sort((a, b) => a.kind.localeCompare(b.kind))))
        .toEqual([{ kind: 'art', status: outcome === 'failure' ? 403 : 200 }, { kind: 'page', status: outcome === 'failure' ? 401 : 200 }]);
      await expect(page.getByTestId('account-name')).toHaveText('Signed in as Second reader');
      await expect(titles(page)).toHaveText(['Replacement title']);
      await expect(page.getByRole('img', { name: 'Loading poster for Replacement title' })).toBeVisible();
      await expect(page.getByTestId('poster')).toHaveCount(0);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.getByTestId('notice')).toHaveCount(0);
      newArt.open();
      await expectPoster(page, 'Replacement title', 23);
      await page.getByRole('button', { name: 'Details for Replacement title' }).click();
      await expect(page.getByTestId('details')).toContainText('Synopsis: Replacement title');
      for (const title of ['Old title', 'Old private movie', 'Late private movie']) {
        await expect(page.getByText(title, { exact: true })).toHaveCount(0);
      }
      expect(mock.pages.map(q => [q.reader.id, q.start])).toEqual([['reader-a', 0], ['reader-a', 2], ['reader-b', 0]]);
      expect(mock.logout).toEqual(['reader-a']);
      mock.audit();
    } finally { oldPage.open(); oldArt.open(); newArt.open(); }
  });
}
