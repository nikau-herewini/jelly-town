// Build and mount static outputs without rewriting routes. These API/dashboard
// fixtures verify client wiring, not official compatibility or real playback.
import { test, expect, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';

let output: string;
test.beforeAll(async () => {
  output = await mkdtemp(join(tmpdir(), 'jt-p06-build-'));
  for (const mode of ['p06', 'p06-fallback']) {
    await build({ mode, logLevel: 'error', build: { outDir: join(output, mode) } });
  }
});
test.afterAll(async () => {
  if (output) await rm(output, { recursive: true, force: true });
});

async function login(page: Page, name: string, remember = false) {
  await page.getByTestId('login-username').fill(name);
  await page.getByTestId('login-password').fill('fixture-password');
  if (remember) await page.getByTestId('login-remember').check();
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('account-name')).toContainText(name);
}

for (const { mode, prefix, href } of [
  { mode: 'p06', prefix: '/family', href: './official/index.html#/dashboard' },
  { mode: 'p06-fallback', prefix: '', href: './stock.html#/dashboard' },
  // Run the same stock-link/role/restore oracle against the actual production payload too.
  { mode: 'client', prefix: '/family', href: './official/index.html#/dashboard' },
]) {
  test(`${mode} mounts ${prefix || '/'} with safe dashboard and hash navigation`, async ({ page, context, baseURL }) => {
    const isClient = mode === 'client';
    const root = isClient ? 'dist/client' : join(output, mode);
    const calls = new Set<string>();
    if (isClient) {
      // Use the before-start prototype audit from P01. A transient probe write must fail
      // even if localStorage is empty when the assertion eventually runs.
      const { storageProbe } = await import(new URL('../../tools/p01/audit.mjs', import.meta.url).href);
      await context.exposeBinding('p01Access', (_source, kind: string) => { calls.add(kind); });
      await context.addInitScript(storageProbe);
    }
    const entry = `${prefix}/web/index.html`;
    const dashboard = `${prefix}/web/${href.slice(2)}`;
    const unexpected: string[] = [];
    let account = '';
    let manifest = false;
    let lazyChunk = false;
    let logouts = 0;
    let currentUserRequests = 0;
    let dashboardRequests = 0;
    let roleIsAdmin = true;
    let tokenExpired = false, restoreOutage = false;
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === baseURL && url.pathname === entry) {
        return route.fulfill({ path: join(root, 'index.html') });
      }
      if (url.origin === baseURL && url.pathname === dashboard.split('#')[0]) {
        dashboardRequests++;
        expect(route.request().headers().authorization).toBeUndefined();
        expect(route.request().headers().referer).toBeUndefined();
        expect(url.search).toBe('');
        return route.fulfill({ contentType: 'text/html', body: '<h1>Dashboard route fixture</h1>' });
      }
      const path = url.pathname.slice(prefix.length);
      if (url.origin !== baseURL || !url.pathname.startsWith(prefix + '/')) {
        unexpected.push(url.origin + url.pathname);
        return route.abort();
      }
      if ((isClient ? /^\/web\/client-assets\/[\w.-]+\.(js|css)$/ : /^\/web\/p06-assets\/[\w.-]+\.(js|css)$/).test(path)) {
        if (path.includes('/hls-')) lazyChunk = true;
        return route.fulfill({ path: join(root, path.slice('/web/'.length)) });
      }
      if (path === '/System/Info/Public') {
        return route.fulfill({ json: { Id: 'fixture', ProductName: 'Jellyfin Server' } });
      }
      if (path === '/Users/AuthenticateByName') {
        account = route.request().postDataJSON().Username;
        // The unverified DTO's policy is deliberately the opposite of Users/Me.
        return route.fulfill({ json: { AccessToken: 'fixture-token', User: { Policy: { IsAdministrator: account !== 'admin' } } } });
      }
      expect(route.request().headers().authorization).toContain('Token="fixture-token"');
      if (path === '/Users/Me') {
        currentUserRequests++;
        if (restoreOutage) return route.fulfill({ status: 503 });
        if (tokenExpired) return route.fulfill({ status: 401 });
        return route.fulfill({ json: { Id: account, Name: account, Policy: { IsAdministrator: account === 'admin' && roleIsAdmin } } });
      }
      if (path === '/Items') {
        const index = Number(url.searchParams.get('startIndex'));
        const items = (account === 'admin' ? ['first', 'second'] : ['limited']).map((id) => ({ Id: id, Name: id }));
        return route.fulfill({ json: { Items: items.slice(index, index + 1), TotalRecordCount: items.length } });
      }
      if (/^\/Items\/[^/]+\/Images\/Primary$/.test(path)) return route.fulfill({ status: 404 });
      if (path === '/Items/second/PlaybackInfo') {
        expect(route.request().postDataJSON()).toMatchObject({ EnableDirectPlay: false, AllowVideoStreamCopy: false });
        return route.fulfill({ json: { PlaySessionId: 'ps', MediaSources: [{ Id: 's', SupportsTranscoding: true,
          TranscodingSubProtocol: 'hls', TranscodingUrl: '/Videos/second/master.m3u8?ApiKey=strip-me' }] } });
      }
      if (path === '/Videos/second/master.m3u8') {
        expect(url.search).toBe('');
        manifest = true;
        // A manifest request is enough here. Actual encoder/decoder tests belong to the lab.
        return route.fulfill({ status: 404 });
      }
      if (path === '/Videos/ActiveEncodings') return route.fulfill({ status: 204 });
      if (path === '/Sessions/Logout') {
        logouts++;
        return route.fulfill({ status: 204 });
      }
      unexpected.push(url.pathname);
      return route.abort();
    });

    await page.goto(entry);
    await expect(page.getByTestId('login-remember')).not.toBeChecked();
    await login(page, 'admin');
    await expect(page.getByTestId('official-dashboard')).toHaveAttribute('href', href);
    await expect(page).toHaveURL(baseURL + entry + '#/movies');
    await page.getByTestId('pager-next').click();
    await expect(page).toHaveURL(baseURL + entry + '#/movies');
    await page.getByTestId('movie-select-second').click();
    await expect(page).toHaveURL(baseURL + entry + '#/details');
    await expect(page.getByTestId('details')).toContainText('second');
    await page.goBack();
    await expect(page).toHaveURL(baseURL + entry + '#/movies');
    await expect(page.getByTestId('details')).toHaveCount(0);
    await page.goForward();
    await expect(page.getByTestId('details')).toContainText('second');
    if (prefix) {
      await page.getByTestId('play').click();
      await expect.poll(() => manifest && lazyChunk).toBe(true);
    }
    await page.reload();
    await expect(page).toHaveURL(baseURL + entry + '#/movies');
    await expect(page.getByTestId('official-dashboard')).toHaveCount(0);
    await login(page, 'admin');
    await expect(page.getByTestId('movie-select-first')).toBeVisible();
    await expect(page.getByTestId('details')).toHaveCount(0);
    await page.getByTestId('movie-select-first').click();
    await expect(page.getByTestId('details')).toContainText('first');
    await page.getByTestId('back').click();
    await expect(page.getByTestId('details')).toHaveCount(0);
    await page.getByTestId('logout').click();
    await expect.poll(() => logouts).toBe(1);
    await login(page, 'limited');
    await expect(page.getByTestId('movie-select-limited')).toBeVisible();
    await expect(page.getByTestId('movie-select-second')).toHaveCount(0);
    await expect(page.getByTestId('official-dashboard')).toHaveCount(0);
    await page.goForward();
    await expect(page).toHaveURL(baseURL + entry + '#/movies');
    await expect(page.getByTestId('details')).toHaveCount(0);
    await page.evaluate(() => { location.hash = '#/unknown'; });
    await expect(page).toHaveURL(baseURL + entry + '#/movies');
    await expect(page.getByTestId('details')).toHaveCount(0);
    expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
    await page.getByTestId('logout').click();
    await expect.poll(() => logouts).toBe(2);
    await login(page, 'admin', true);
    await page.getByTestId('pager-next').click();
    await page.getByTestId('movie-select-second').click();
    await expect(page.getByTestId('details')).toBeVisible();
    if (isClient) {
      await expect(page.getByText(/signs in separately/)).toBeVisible();
      restoreOutage = true;
      await page.reload();
      await expect(page.getByTestId('login-error')).toContainText('Cannot reach the server');
      await expect(page.getByTestId('account-name')).toHaveCount(0);
      await expect(page.getByTestId('movie-list')).toHaveCount(0);
      expect(await page.evaluate(() => localStorage.length)).toBe(1);
      restoreOutage = false;
      await page.getByTestId('login-retry').click();
      await expect(page.getByTestId('account-name')).toContainText('admin');
    }
    const beforeRestore = currentUserRequests;
    const key = `jelly-town.auth.v1:${baseURL}${prefix}`;
    expect(await page.evaluate((key) => ({ keys: Object.keys(localStorage),
      fields: Object.keys(JSON.parse(localStorage.getItem(key)!)).sort(), sessionKeys: Object.keys(sessionStorage) }), key))
      .toEqual({ keys: [key], fields: ['deviceId', 'serverId', 'token'], sessionKeys: [] });
    roleIsAdmin = false;
    await page.reload();
    await expect(page).toHaveURL(baseURL + entry + '#/movies');
    await expect(page.getByTestId('account-name')).toContainText('admin');
    expect(currentUserRequests).toBe(beforeRestore + 1);
    await expect(page.getByTestId('movie-select-first')).toBeVisible();
    await expect(page.getByTestId('details')).toHaveCount(0);
    await expect(page.getByTestId('official-dashboard')).toHaveCount(0);

    roleIsAdmin = true;
    await page.reload();
    await expect(page.getByTestId('official-dashboard')).toBeVisible();
    roleIsAdmin = false;
    await page.getByTestId('official-dashboard').click();
    await expect(page.getByTestId('official-dashboard')).toHaveCount(0);
    expect(dashboardRequests).toBe(0);

    roleIsAdmin = true;
    await page.reload();
    const shortcut = page.getByTestId('official-dashboard');
    await expect(shortcut).toBeVisible();
    const [stock] = await Promise.all([context.waitForEvent('page'), shortcut.click()]);
    await expect(stock).toHaveURL(baseURL + dashboard);
    await expect(stock.getByRole('heading', { name: 'Dashboard route fixture' })).toBeVisible();
    expect(dashboardRequests).toBe(1);
    await stock.close();

    tokenExpired = true;
    await shortcut.click();
    await expect(page.getByTestId('login-error')).toContainText('Session expired');
    expect(dashboardRequests).toBe(1);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);

    tokenExpired = false;
    await login(page, 'admin', true);
    expect(await page.evaluate(() => localStorage.length)).toBe(1);
    await page.getByTestId('logout').click();
    await expect.poll(() => logouts).toBe(3);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    await page.reload();
    await expect(page.getByTestId('login-username')).toBeVisible();
    await expect(page.getByTestId('official-dashboard')).toHaveCount(0);
    if (isClient) {
      type Audited = Window & { p01Audit(): Promise<{ local: number; authFields: string[]; session: number; idb: number; cache: number; sw: number; opfs: number }> };
      expect(await page.evaluate(() => (window as unknown as Audited).p01Audit())).toMatchObject({
        local: 0, authFields: [], session: 0, idb: 0, cache: 0, sw: 0, opfs: 0,
      });
      expect([...calls].sort()).toEqual(['local.getItem.auth', 'local.removeItem.auth', 'local.setItem.auth']);
      expect(await context.cookies()).toEqual([]);
    }
    expect(unexpected).toEqual([]);
  });
}
