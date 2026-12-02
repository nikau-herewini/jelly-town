// Fixture browser tests for the P01 diagnostic client (apps/client/p01.html).
//
// Every test here replaces the Jellyfin API with deterministic request fixtures via
// Playwright route interception, in a fresh isolated browser context. These are MOCK
// tests: they verify UI wiring, auth/browse/player state transitions and account fencing,
// but they are NOT real-server evidence and must never be used to claim P01 connectivity,
// permissions, transcoding or actual playback. Real-server evidence belongs to the
// p01:real run (see docs/TESTING.md and docs/validation/P01-jellyfin/EXPERIMENT.md).
//
// The suite runs against the built entry served at http://127.0.0.1:18797/web/p01.html
// by the shared browser config (tests/browser.config.ts).

import { test, expect, type Page, type Route } from '@playwright/test';

const ENTRY = '/web/p01.html';

const PUBLIC_INFO = {
  Id: 'server-1',
  ServerName: 'Lab Server',
  Version: '12.4.0',
  ProductName: 'Jellyfin Server',
};

// 1x1 transparent PNG used as poster bytes (and, where needed, media bytes).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

type FixtureMovie = {
  id: string;
  title: string;
  year?: number;
  genres?: string[];
  overview?: string;
  runtimeTicks?: number;
  resumeTicks?: number;
  watched?: boolean;
  primaryTag?: string;
};

function movieDto(m: FixtureMovie): Record<string, unknown> {
  const dto: Record<string, unknown> = {
    Id: m.id,
    Name: m.title,
    ProductionYear: m.year,
    Genres: m.genres ?? [],
    Overview: m.overview ?? '',
    RunTimeTicks: m.runtimeTicks ?? 3_600_000_000_0,
    UserData: { PlaybackPositionTicks: m.resumeTicks ?? 0, Played: m.watched ?? false },
  };
  if (m.primaryTag) {
    dto.ImageTags = { Primary: m.primaryTag };
    dto.ImageBlurHashes = { Primary: { [m.primaryTag]: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj' } };
  }
  return dto;
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

type UserInfo = { id: string; name: string };

type MockState = {
  currentUser: string;
  users: Record<string, UserInfo>;
  catalogues: Record<string, FixtureMovie[]>;
  authenticateStatus: number;
  usersMeStatus: number;
  itemsStatus: number;
  posterStatus: number;
  abortProbe: boolean;
  abortAuthenticate: boolean;
  abortUsersMe: boolean;
  abortItems: boolean;
  abortLogout: boolean;
  delayItemsMs: number;
  delayPosterMs: number;
  mediaAbort: boolean;
  holdItems: { user: string; startIndex: number } | null;
  holdPoster: string | null;
  holdPlaybackInfo: boolean;
  itemsHoldReached: boolean;
  posterHoldReached: boolean;
  playbackHoldReached: boolean;
  releaseItems: (() => void) | null;
  releasePoster: (() => void) | null;
  releasePlaybackInfo: (() => void) | null;
  counters: {
    items: number;
    posters: number;
    playbackInfo: number;
    playing: number;
    stopped: number;
    logout: number;
    watched: number;
  };
};

function newState(): MockState {
  return {
    currentUser: 'alice',
    users: {},
    catalogues: {},
    authenticateStatus: 200,
    usersMeStatus: 200,
    itemsStatus: 200,
    posterStatus: 200,
    abortProbe: false,
    abortAuthenticate: false,
    abortUsersMe: false,
    abortItems: false,
    abortLogout: false,
    delayItemsMs: 0,
    delayPosterMs: 0,
    mediaAbort: true,
    holdItems: null,
    holdPoster: null,
    holdPlaybackInfo: false,
    itemsHoldReached: false,
    posterHoldReached: false,
    playbackHoldReached: false,
    releaseItems: null,
    releasePoster: null,
    releasePlaybackInfo: null,
    counters: { items: 0, posters: 0, playbackInfo: 0, playing: 0, stopped: 0, logout: 0, watched: 0 },
  };
}

function intercept(url: URL): boolean {
  const p = url.pathname;
  return (
    p === '/System/Info/Public' ||
    p === '/Users/AuthenticateByName' ||
    p === '/Users/Me' ||
    p === '/Items' ||
    p.includes('/Items/') ||
    p.includes('/Sessions/') ||
    p.includes('/UserPlayedItems/') ||
    p.startsWith('/Videos/')
  );
}

function itemsResponse(state: MockState, startIndex: number) {
  const catalogue = state.catalogues[state.currentUser] ?? [];
  const items = catalogue.slice(startIndex, startIndex + 1).map(movieDto);
  return {
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ Items: items, TotalRecordCount: catalogue.length }),
  };
}

function playbackInfoResponse() {
  return {
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      PlaySessionId: 'ps-1',
      MediaSources: [
        {
          Id: 'src-1',
          Container: 'mp4',
          Protocol: 'File',
          SupportsDirectPlay: true,
          SupportsDirectStream: true,
          SupportsTranscoding: true,
          Path: '/media/test.mp4',
          RunTimeTicks: 3_600_000_000_0,
          MediaStreams: [
            { Index: 0, Type: 'Video', Codec: 'h264' },
            { Index: 1, Type: 'Audio', Codec: 'aac', Language: 'eng', DisplayTitle: 'English' },
            { Index: 2, Type: 'Audio', Codec: 'mp3', Language: 'fra', DisplayTitle: 'French' },
            { Index: 3, Type: 'Subtitle', Codec: 'srt', Language: 'eng', DisplayTitle: 'English' },
          ],
        },
      ],
    }),
  };
}

async function installMock(page: Page, state: MockState): Promise<void> {
  await page.route(intercept, async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    if (path === '/System/Info/Public') {
      if (state.abortProbe) return route.abort('failed');
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PUBLIC_INFO) });
    }

    if (path === '/Users/AuthenticateByName' && method === 'POST') {
      if (state.abortAuthenticate) return route.abort('failed');
      if (state.authenticateStatus !== 200) {
        return route.fulfill({ status: state.authenticateStatus, contentType: 'application/json', body: JSON.stringify({}) });
      }
      const body = (route.request().postDataJSON() ?? {}) as { Username?: string };
      const username = body.Username ?? 'alice';
      state.currentUser = username;
      const user = state.users[username] ?? { id: `u-${username}`, name: username };
      state.users[username] = user;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ AccessToken: 'token-secret', ServerId: 'server-1', User: { Id: user.id, Name: user.name } }),
      });
    }

    if (path === '/Users/Me' && method === 'GET') {
      if (state.abortUsersMe) return route.abort('failed');
      if (state.usersMeStatus !== 200) {
        return route.fulfill({ status: state.usersMeStatus, contentType: 'application/json', body: JSON.stringify({}) });
      }
      const user = state.users[state.currentUser] ?? { id: `u-${state.currentUser}`, name: state.currentUser };
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ Id: user.id, Name: user.name, ServerId: 'server-1' }),
      });
    }

    const posterMatch = path.match(/^\/Items\/([^/]+)\/Images\/Primary$/);
    if (posterMatch && method === 'GET') {
      state.counters.posters += 1;
      const id = decodeURIComponent(posterMatch[1]);
      if (state.posterStatus !== 200) {
        return route.fulfill({ status: state.posterStatus, contentType: 'application/json', body: JSON.stringify({}) });
      }
      if (state.holdPoster === id) {
        state.posterHoldReached = true;
        const response = { status: 200, contentType: 'image/png', body: PNG };
        const gate = deferred();
        state.releasePoster = gate.resolve;
        await gate.promise;
        try {
          return await route.fulfill(response);
        } catch {
          return; // Aborted by the client on switch/logout.
        }
      }
      if (state.delayPosterMs > 0) await new Promise((r) => setTimeout(r, state.delayPosterMs));
      const catalogue = state.catalogues[state.currentUser] ?? [];
      const movie = catalogue.find((m) => m.id === id && m.primaryTag);
      if (!movie) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({}) });
      return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    }

    if (path.endsWith('/PlaybackInfo') && method === 'POST') {
      state.counters.playbackInfo += 1;
      if (state.holdPlaybackInfo) {
        state.playbackHoldReached = true;
        const response = playbackInfoResponse();
        const gate = deferred();
        state.releasePlaybackInfo = gate.resolve;
        await gate.promise;
        try {
          return await route.fulfill(response);
        } catch {
          return; // Aborted by the client on switch/logout.
        }
      }
      return route.fulfill(playbackInfoResponse());
    }

    if (path === '/Items' && method === 'GET') {
      state.counters.items += 1;
      const startIndex = Number(url.searchParams.get('startIndex') ?? '0');
      if (state.abortItems) return route.abort('failed');
      if (state.itemsStatus !== 200) {
        return route.fulfill({ status: state.itemsStatus, contentType: 'application/json', body: JSON.stringify({}) });
      }
      if (state.holdItems && state.holdItems.user === state.currentUser && state.holdItems.startIndex === startIndex) {
        state.itemsHoldReached = true;
        // Capture A's page payload now, before the barrier: after the switch state.currentUser
        // is B, and building the response late would make the assertion vacuous.
        const response = itemsResponse(state, startIndex);
        const gate = deferred();
        state.releaseItems = gate.resolve;
        await gate.promise;
        try {
          return await route.fulfill(response);
        } catch {
          return; // Aborted by the client on switch/logout.
        }
      }
      if (state.delayItemsMs > 0) await new Promise((r) => setTimeout(r, state.delayItemsMs));
      return route.fulfill(itemsResponse(state, startIndex));
    }

    if (path === '/Sessions/Playing' && method === 'POST') {
      state.counters.playing += 1;
      return route.fulfill({ status: 204, body: '' });
    }
    if (path === '/Sessions/Playing/Progress' && method === 'POST') {
      return route.fulfill({ status: 204, body: '' });
    }
    if (path === '/Sessions/Playing/Stopped' && method === 'POST') {
      state.counters.stopped += 1;
      return route.fulfill({ status: 204, body: '' });
    }
    if (path === '/Sessions/Logout' && method === 'POST') {
      state.counters.logout += 1;
      if (state.abortLogout) return route.abort('failed');
      return route.fulfill({ status: 204, body: '' });
    }

    if (path.includes('/UserPlayedItems/')) {
      state.counters.watched += 1;
      return route.fulfill({ status: 204, body: '' });
    }

    if (path.startsWith('/Videos/')) {
      if (state.mediaAbort) return route.abort('failed');
      return route.fulfill({ status: 200, contentType: 'video/mp4', body: PNG });
    }

    return route.abort('failed');
  });
}

async function login(page: Page, username: string, password = 'pw'): Promise<void> {
  await page.getByTestId('login-username').fill(username);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
}

const alpha = (): FixtureMovie => ({ id: 'a1', title: 'Alpha', year: 2021, genres: ['Action'], primaryTag: 'tag-a1' });
const beta = (): FixtureMovie => ({ id: 'a2', title: 'Beta', year: 2022, genres: ['Drama'], primaryTag: 'tag-a2' });
const bravo = (): FixtureMovie => ({ id: 'b1', title: 'Bravo', year: 2023, genres: ['Comedy'], primaryTag: 'tag-b1' });

test('native media cannot follow a redirect outside the root installation origin', async ({ page }) => {
  const state = newState(); state.catalogues.alice = [alpha()];
  await installMock(page,state);
  let redirects = 0, foreignRequests = 0;
  await page.route('http://127.0.0.1:18999/**', route => { foreignRequests++; return route.abort(); });
  await page.route('**/Videos/*/stream?**', route => {
    redirects++;
    return route.fulfill({ status:302, headers:{location:'http://127.0.0.1:18999/refused.mp4'} });
  });
  await page.goto(ENTRY); await login(page,'alice');
  await page.evaluate(() => document.addEventListener('securitypolicyviolation', event => {
    if (event.effectiveDirective === 'media-src') document.body.dataset.mediaBlocked = 'true';
  }));
  await page.getByTestId('movie-select-a1').click(); await page.getByTestId('play').click();
  await expect(page.locator('body')).toHaveAttribute('data-media-blocked','true');
  expect(redirects).toBeGreaterThan(0); expect(foreignRequests).toBe(0);
});

test.describe('auth fixture states', () => {
  test('logs in by name and shows the account, paging and a real poster', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [alpha(), beta()] };
    await installMock(page, state);
    await page.goto(ENTRY);

    await login(page, 'alice');
    await expect(page.getByTestId('account-name')).toContainText('Alice');
    await expect(page.getByTestId('movie-list')).toContainText('Alpha');
    await expect(page.getByTestId('pager-status')).toContainText('Page 1 of 2');
    await expect(page.getByAltText('Poster for Alpha')).toBeVisible();
  });

  test('reports invalid credentials on 401', async ({ page }) => {
    const state = newState();
    state.authenticateStatus = 401;
    await installMock(page, state);
    await page.goto(ENTRY);

    await login(page, 'alice');
    await expect(page.getByTestId('login-error')).toContainText('Invalid username or password.');
  });

  test('reports access denied on 403', async ({ page }) => {
    const state = newState();
    state.authenticateStatus = 403;
    await installMock(page, state);
    await page.goto(ENTRY);

    await login(page, 'alice');
    await expect(page.getByTestId('login-error')).toContainText('Access denied for this account.');
  });

  test('reports a network failure and offers retry without account data', async ({ page }) => {
    const state = newState();
    state.abortAuthenticate = true;
    await installMock(page, state);
    await page.goto(ENTRY);

    await login(page, 'alice');
    await expect(page.getByTestId('login-error')).toContainText('Cannot reach the server.');
    await expect(page.getByTestId('account-name')).toHaveCount(0);
  });

  test('fails closed with a retry screen when the probe cannot be reached', async ({ page }) => {
    const state = newState();
    state.abortProbe = true;
    await installMock(page, state);
    await page.goto(ENTRY);

    await expect(page.getByTestId('boot-error')).toContainText('Cannot reach the server.');
    await expect(page.getByTestId('boot-retry')).toBeVisible();
    await expect(page.getByTestId('login-username')).toHaveCount(0);
  });

  test('restores a remembered login after reload', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [alpha()] };
    await installMock(page, state);
    await page.goto(ENTRY);

    await page.getByTestId('login-username').fill('alice');
    await page.getByTestId('login-password').fill('pw');
    await page.getByTestId('login-remember').check();
    await page.getByTestId('login-submit').click();
    await expect(page.getByTestId('account-name')).toContainText('Alice');

    await page.reload();
    await expect(page.getByTestId('account-name')).toContainText('Alice');
    await expect(page.getByTestId('movie-list')).toContainText('Alpha');
  });

  test('restore network failure shows retry and no account data', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [alpha()] };
    await installMock(page, state);
    await page.goto(ENTRY);

    await page.getByTestId('login-username').fill('alice');
    await page.getByTestId('login-password').fill('pw');
    await page.getByTestId('login-remember').check();
    await page.getByTestId('login-submit').click();
    await expect(page.getByTestId('account-name')).toContainText('Alice');

    state.abortUsersMe = true;
    await page.reload();
    await expect(page.getByTestId('login-error')).toContainText('Cannot reach the server.');
    await expect(page.getByTestId('login-retry')).toBeVisible();
    await expect(page.getByTestId('account-name')).toHaveCount(0);
  });
});

test.describe('browse fixture states', () => {
  test('returns to login on a 401 page request (reauth) and clears rows', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [alpha(), beta()] };
    await installMock(page, state);
    await page.goto(ENTRY);
    await login(page, 'alice');
    await expect(page.getByTestId('movie-list')).toContainText('Alpha');

    state.itemsStatus = 401;
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('login-error')).toContainText('Session expired. Please sign in again.');
    await expect(page.getByTestId('account-name')).toHaveCount(0);
    await expect(page.getByTestId('movie-list')).toHaveCount(0);
  });

  test('keeps the session and shows denial on a 403 page request', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [alpha(), beta()] };
    await installMock(page, state);
    await page.goto(ENTRY);
    await login(page, 'alice');
    await expect(page.getByTestId('movie-list')).toContainText('Alpha');

    await page.getByTestId('movie-select-a1').click();
    await expect(page.getByTestId('details')).toBeVisible();
    state.itemsStatus = 403;
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('browse-error')).toContainText('Access denied for this library or operation.');
    await expect(page.getByTestId('account-name')).toContainText('Alice');
    await expect(page.getByTestId('login-username')).toHaveCount(0);
    await expect(page.getByTestId('details')).toHaveCount(0);
    await expect(page.getByTestId('poster')).toHaveCount(0);
    await page.getByTestId('search').fill('Alpha');
    await expect(page.getByTestId('search-empty')).toBeVisible();
    await page.getByTestId('search').fill('');
    state.itemsStatus = 200; state.catalogues = {alice:[beta()]};
    await page.getByTestId('browse-retry').click();
    await expect(page.getByTestId('movie-list')).toContainText('Beta');
  });

  test('keeps the session and offers retry when a page request cannot be reached', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [alpha(), beta()] };
    await installMock(page, state);
    await page.goto(ENTRY);
    await login(page, 'alice');
    await expect(page.getByTestId('movie-list')).toContainText('Alpha');

    state.abortItems = true;
    await page.getByTestId('pager-next').click();
    await expect(page.getByTestId('browse-error')).toContainText('Cannot reach the server.');
    await expect(page.getByTestId('browse-retry')).toBeVisible();
    await expect(page.getByTestId('account-name')).toContainText('Alice');
    await expect(page.getByTestId('login-username')).toHaveCount(0);
  });

  test('shows an empty-library state when there are no movies', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [] };
    await installMock(page, state);
    await page.goto(ENTRY);
    await login(page, 'alice');
    await expect(page.getByTestId('empty')).toContainText('No movies available in this library.');
  });

  test('shows loading states for a slow page and poster, then content', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [alpha()] };
    state.delayItemsMs = 600;
    state.delayPosterMs = 600;
    await installMock(page, state);
    await page.goto(ENTRY);

    await login(page, 'alice');
    await expect(page.getByTestId('loading')).toBeVisible();
    await expect(page.getByTestId('movie-list')).toContainText('Alpha');
    await expect(page.getByTestId('poster-loading')).toBeVisible();
    await expect(page.getByAltText('Poster for Alpha')).toBeVisible();
  });

  test('shows a labelled placeholder when a movie has no primary poster', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [{ id: 'a1', title: 'Alpha', year: 2021, genres: ['Action'] }] };
    await installMock(page, state);
    await page.goto(ENTRY);
    await login(page, 'alice');
    await expect(page.getByTestId('movie-list')).toContainText('Alpha');
    await expect(page.getByTestId('poster-placeholder')).toBeVisible();
  });

  test('treats a poster 401 as an expired session, not missing art', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [alpha()] };
    state.posterStatus = 401;
    await installMock(page, state);
    await page.goto(ENTRY);
    await login(page, 'alice');
    await expect(page.getByTestId('login-error')).toContainText('Session expired. Please sign in again.');
    await expect(page.getByTestId('account-name')).toHaveCount(0);
  });

  test('removes a denied item from the directory on a poster 403', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [alpha()] };
    state.posterStatus = 403;
    await installMock(page, state);
    await page.goto(ENTRY);
    await login(page, 'alice');
    await expect(page.getByTestId('movie-row-a1')).toHaveCount(0);
    await expect(page.getByTestId('movie-list')).not.toContainText('Alpha');
    await expect(page.getByTestId('notice')).toContainText('access was denied');
  });

  test('toggles watched state through the standard endpoint', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [alpha()] };
    await installMock(page, state);
    await page.goto(ENTRY);
    await login(page, 'alice');

    await page.getByTestId('movie-select-a1').click();
    await expect(page.getByTestId('watch-toggle')).toHaveText('Mark as watched');
    await page.getByTestId('watch-toggle').click();
    await expect(page.getByTestId('watch-toggle')).toHaveText('Mark as unwatched');
    expect(state.counters.watched).toBeGreaterThanOrEqual(1);
  });

  test('offers Resume for an in-progress movie', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [{ ...alpha(), resumeTicks: 600_000_000_0 }] };
    await installMock(page, state);
    await page.goto(ENTRY);
    await login(page, 'alice');

    await page.getByTestId('movie-select-a1').click();
    await expect(page.getByTestId('resume')).toBeVisible();
    await expect(page.getByTestId('play')).toHaveCount(0);
  });

  test('play issues PlaybackInfo, exposes stop, and stop releases the intent', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [alpha()] };
    await installMock(page, state);
    await page.goto(ENTRY);
    await login(page, 'alice');

    await page.getByTestId('movie-select-a1').click();
    await expect(page.getByTestId('video-host')).toBeHidden();
    await page.getByTestId('play').click();
    await expect(page.getByTestId('stop')).toBeVisible();
    await expect(page.getByTestId('video-host')).toBeVisible();
    expect(state.counters.playbackInfo).toBeGreaterThanOrEqual(1);
    await page.getByTestId('stop').click();
    await expect(page.getByTestId('stop')).toBeHidden();
  });
});

test.describe('gate 3 account isolation fixtures', () => {
  test('holds an A page and A poster, switches to B, then releases both with zero A leakage', async ({ page }) => {
    const state = newState();
    state.users = {
      alice: { id: 'u-alice', name: 'Alice' },
      bob: { id: 'u-bob', name: 'Bob' },
    };
    state.catalogues = { alice: [alpha(), beta()], bob: [bravo()] };
    state.holdPoster = 'a1';
    state.holdItems = { user: 'alice', startIndex: 1 };
    await installMock(page, state);
    await page.goto(ENTRY);

    // Login as A: page 0 resolves (Alpha), its poster is held.
    await login(page, 'alice');
    await expect(page.getByTestId('movie-list')).toContainText('Alpha');
    await page.getByTestId('movie-select-a1').click();
    await expect(page.getByTestId('details')).toContainText('Alpha');

    // Hold A's second page too. Wait until BOTH the poster and page requests are actually
    // held at the barrier before switching; otherwise the release below would be a no-op.
    await page.getByTestId('pager-next').click();
    await expect.poll(() => state.posterHoldReached && state.itemsHoldReached, { timeout: 5000 }).toBe(true);

    await page.getByTestId('logout').click();
    await login(page, 'bob');
    await expect(page.getByTestId('account-name')).toContainText('Bob');
    await expect(page.getByTestId('movie-list')).toContainText('Bravo');

    // Release A's held page and poster now that B is active. Fail loudly if a hold never
    // reached the barrier.
    if (!state.releasePoster || !state.releaseItems) {
      throw new Error('expected both A holds to be reached before release');
    }
    state.releasePoster();
    state.releaseItems();
    await page.waitForTimeout(100);

    await expect(page.getByTestId('movie-list')).toContainText('Bravo');
    await expect(page.getByTestId('movie-list')).not.toContainText('Alpha');
    await expect(page.getByTestId('movie-list')).not.toContainText('Beta');
    await expect(page.getByTestId('details')).toHaveCount(0);
    await expect(page.getByAltText('Poster for Alpha')).toHaveCount(0);
    await expect(page.getByAltText('Poster for Beta')).toHaveCount(0);
    await expect(page.getByTestId('video-host')).toBeHidden();
  });

  test('holds an A player negotiation, switches to B, then releases with zero A leakage', async ({ page }) => {
    const state = newState();
    state.users = {
      alice: { id: 'u-alice', name: 'Alice' },
      bob: { id: 'u-bob', name: 'Bob' },
    };
    state.catalogues = { alice: [alpha()], bob: [bravo()] };
    state.holdPlaybackInfo = true;
    await installMock(page, state);
    await page.goto(ENTRY);

    await login(page, 'alice');
    await page.getByTestId('movie-select-a1').click();
    await page.getByTestId('play').click();
    await expect(page.getByTestId('playback-status')).toBeVisible();
    await expect.poll(() => state.playbackHoldReached, { timeout: 5000 }).toBe(true);

    await page.getByTestId('logout').click();
    await login(page, 'bob');
    await expect(page.getByTestId('account-name')).toContainText('Bob');
    await expect(page.getByTestId('movie-list')).toContainText('Bravo');

    if (!state.releasePlaybackInfo) {
      throw new Error('expected the A playback hold to be reached before release');
    }
    state.releasePlaybackInfo();
    await page.waitForTimeout(100);

    await expect(page.getByTestId('movie-list')).not.toContainText('Alpha');
    await expect(page.getByTestId('details')).toHaveCount(0);
    await expect(page.getByTestId('video-host')).toBeHidden();
  });
});

test.describe('logout fixture states', () => {
  test('clears rows and local auth, and notes an unconfirmed remote logout on network loss', async ({ page }) => {
    const state = newState();
    state.users = { alice: { id: 'u-alice', name: 'Alice' } };
    state.catalogues = { alice: [alpha()] };
    await installMock(page, state);
    await page.goto(ENTRY);
    await login(page, 'alice');
    await expect(page.getByTestId('movie-list')).toContainText('Alpha');

    state.abortLogout = true;
    await page.getByTestId('logout').click();
    await expect(page.getByTestId('login-username')).toBeVisible();
    await expect(page.getByTestId('account-name')).toHaveCount(0);
    await expect(page.getByTestId('movie-list')).toHaveCount(0);
    await expect(page.getByTestId('login-error')).toContainText('Signed out locally.');
  });
});
