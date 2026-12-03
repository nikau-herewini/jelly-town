// P06 probes of the matching stock web client on a caller-verified disposable lab.
// Only the caller owns contexts, JT account transitions, and deployment changes.
const timeout = 12_000;
const dashboard = '/dashboard';
const libraries = '/dashboard/libraries';
const systemInfo = '/System/Info';
const virtualFolders = '/Library/VirtualFolders';
const manualName = '#txtManualName:visible';
const shortcutByName = page => page.getByTestId('official-dashboard');

function check(ok, reason) {
  if (!ok) {
    const error = new Error(reason);
    error.safe = true;
    throw error;
  }
}

async function safe(stage, run) {
  try { return await run(); }
  catch (error) {
    if (error?.safe) throw error;
    // Playwright errors can include field values, navigation URLs or DOM snippets.
    check(false, `${stage}: ${error?.name === 'TimeoutError' ? 'required browser state timed out' : 'browser probe failed'}`);
  }
}

function target(baseUrl, officialPath) {
  const base = new URL(baseUrl);
  const prefix = base.pathname.replace(/\/$/, '');
  check(((base.origin === 'http://127.0.0.1:18798' && prefix === '') ||
    (base.origin === 'http://127.0.0.1:18799' && prefix === '/family')) &&
    !base.username && !base.password && !base.search && !base.hash, 'Invalid disposable lab base');
  const entry = new URL(officialPath, `${base.origin}${prefix}/`);
  check(entry.origin === base.origin && entry.pathname.startsWith(`${prefix}/web/`) &&
    !entry.username && !entry.password && !entry.search && !entry.hash, 'Invalid stock entry path');
  return { base, prefix, entry };
}

const hashPath = url => new URL(url).hash.replace(/^#!?/, '').split('?')[0].replace(/\/$/, '');
const apiUrl = ({ base, prefix }, path) => `${base.origin}${prefix}${path}`;
const routeUrl = ({ entry }, path) => `${entry.href}#${path}`;

function matchApi(response, setup, path, method = 'GET') {
  const url = new URL(response.url());
  return url.origin === setup.base.origin && url.pathname.toLowerCase() === `${setup.prefix}${path}`.toLowerCase() &&
    response.request().method() === method;
}

function waitApi(page, setup, path, method) {
  return page.waitForResponse(r => matchApi(r, setup, path, method), { timeout });
}

async function json(response) {
  check(response.ok() && /^application\/(?:[\w.+-]+\+)?json\b/i.test(response.headers()['content-type'] ?? ''),
    'Official request did not return successful API JSON');
  return response.json();
}

function assertEntry(url, { entry }) {
  const actual = new URL(url);
  check(actual.origin === entry.origin && actual.pathname === entry.pathname && !actual.search &&
    !actual.username && !actual.password, 'Official navigation escaped the installed entry or included URL parameters');
}

function watchNavigation(page, setup) {
  let unsafe = 0, workerResponses = 0, entered = false;
  const inspect = raw => {
    if (!entered && (!raw || raw === 'about:blank')) return;
    const url = new URL(raw);
    if (url.origin !== setup.entry.origin || url.pathname !== setup.entry.pathname || url.search ||
      url.username || url.password || /(?:access[_-]?token|api[_-]?key|authorization|token)(?:=|%3d)/i.test(url.hash)) unsafe++;
    else entered = true;
  };
  const request = req => {
    if (!req.isNavigationRequest()) return;
    // A service-worker request or the initial request of a popup can lack a frame.
    let frame;
    try { frame = req.frame(); } catch { return; }
    if (frame !== page.mainFrame()) return;
    for (let hop = req; hop; hop = hop.redirectedFrom()) inspect(hop.url());
  };
  const navigation = frame => { if (frame === page.mainFrame()) inspect(frame.url()); };
  const response = res => {
    request(res.request());
    if (res.fromServiceWorker() && new URL(res.url()).origin === setup.base.origin) workerResponses++;
  };
  page.on('request', request);
  page.on('framenavigated', navigation);
  page.on('response', response);
  inspect(page.url());
  return {
    assertClean() { check(unsafe === 0, 'Official navigation included parameters or left the installed entry'); },
    countWorkerResponses() { return workerResponses; },
    stop() { page.off('request', request); page.off('framenavigated', navigation); page.off('response', response); },
  };
}

// Scope is the page's origin for stores and registrations. Do not inspect stored values,
// cookie names, registration scopes, script URLs, or cache/database names.
export function officialStorage(page) {
  return safe('Official storage counters', async () => {
    const counts = await page.evaluate(async () => {
      const [databases, caches, registrations] = await Promise.all([
        indexedDB.databases?.(), globalThis.caches?.keys(), navigator.serviceWorker?.getRegistrations(),
      ]);
      return {
        local: localStorage.length, session: sessionStorage.length, idb: databases?.length ?? null,
        cache: caches?.length ?? null, sw: registrations?.length ?? null,
        swController: navigator.serviceWorker ? Number(Boolean(navigator.serviceWorker.controller)) : null,
      };
    });
    return { ...counts, cookies: (await page.context().cookies(new URL(page.url()).origin)).length };
  });
}

async function login(page, setup, credentials, isAdministrator) {
  const name = page.locator(manualName);
  const manual = page.locator('.btnManual:visible');
  // Wait for the populated stock picker, not the pre-hydration Manual button.
  await name.or(page.locator('#divUsers [data-userid]:visible').first()).first().waitFor({ timeout });
  if (!await name.isVisible()) await manual.click({ timeout });
  await name.fill(credentials.username, { timeout });
  const password = page.locator('#txtManualPassword:visible');
  await password.fill(credentials.password, { timeout });
  const [response] = await Promise.all([
    waitApi(page, setup, '/Users/AuthenticateByName', 'POST'),
    password.press('Enter', { timeout }),
  ]);
  const { User, ServerId, AccessToken } = await json(response);
  check(User?.Name === credentials.username && User.Policy?.IsAdministrator === isAdministrator &&
    typeof AccessToken === 'string' && AccessToken.length > 0, 'Official sign-in did not establish the expected account role');
  await page.waitForURL(url => /^\/(?:home|dashboard)(?:\/|$)/i.test(hashPath(url)), { timeout });
  const loginAuthorization = await response.request().headerValue('authorization');
  return { serverId: ServerId, token: AccessToken, loginAuthorization };
}

async function stockDashboardLink(page) {
  const link = page.locator('a[href="#/dashboard"]:visible').first();
  if (!await link.isVisible()) await page.locator('.mainDrawerButton:visible').first().click({ timeout });
  await link.click({ timeout });
}

async function authMatches(response, token) {
  check(!response.fromServiceWorker(), 'Service worker served an official privileged read instead of a fresh network response');
  const request = response.request();
  const [auth, legacyToken] = await Promise.all([
    request.headerValue('authorization'), request.headerValue('x-emby-token'),
  ]);
  check(legacyToken === token || auth?.match(/\bToken="([^"]+)"/i)?.[1] === token ||
    auth === `Bearer ${token}`, 'Official privileged read did not use the independently authenticated session');
}

async function inspectDashboard(page, setup, expected, token, navigate) {
  const [response] = await Promise.all([waitApi(page, setup, systemInfo), navigate()]);
  const info = await json(response);
  await authMatches(response, token);
  check(info.Id === expected.serverId && info.ServerName === expected.serverName, 'Official dashboard server identity mismatch');
  await page.waitForURL(url => hashPath(url) === dashboard, { timeout });
  assertEntry(page.url(), setup);
  await page.getByText(/^Server name:?$/i).filter({ visible: true }).first().waitFor({ timeout });
  await page.getByText(expected.serverName, { exact: true }).filter({ visible: true }).first().waitFor({ timeout });
}

async function inspectLibraries(page, setup, expected, token, navigate) {
  const [response] = await Promise.all([waitApi(page, setup, virtualFolders), navigate()]);
  const folders = await json(response);
  await authMatches(response, token);
  check(Array.isArray(folders) && folders.length === expected.libraryNames.length &&
    [...folders.map(folder => folder.Name)].sort().every((name, i) => name === [...expected.libraryNames].sort()[i]),
  'Official dashboard library membership mismatch');
  await page.waitForURL(url => hashPath(url) === libraries, { timeout });
  assertEntry(page.url(), setup);
  await page.getByText('Add Media Library', { exact: true }).filter({ visible: true }).first().waitFor({ timeout });
  for (const name of expected.libraryNames) {
    await page.getByText(name, { exact: true }).filter({ visible: true }).first().waitFor({ timeout });
  }
}

async function openShortcut(context, jtPage, link, setup) {
  await link.waitFor({ timeout });
  const href = new URL(await link.getAttribute('href'), jtPage.url());
  assertEntry(href, setup);
  check(['', '#/dashboard', '#!/dashboard'].includes(href.hash), 'JT shortcut included an unexpected fragment');
  // A normal new-tab gesture preserves the JT page when the link defaults to the same tab.
  const button = await link.getAttribute('target') === '_blank' ? 'left' : 'middle';
  const opened = context.waitForEvent('page', { timeout }).then(page => ({ page, navigation: watchNavigation(page, setup) }));
  const [{ page, navigation }] = await Promise.all([opened, link.click({ button, timeout })]);
  try {
    navigation.assertClean();
    // JT opens a blank tab while it verifies the current account with the server.
    await page.waitForURL(url => url.origin === setup.entry.origin && url.pathname === setup.entry.pathname,
      { waitUntil: 'domcontentloaded', timeout });
    navigation.assertClean();
    assertEntry(page.url(), setup);
    return { page, navigation };
  } catch (error) {
    navigation.stop();
    throw error;
  }
}

// Pass an installed JT page already signed in as A. afterSwitch runs on the same
// retained official session. The callback must assert B's JT identity and no stale data.
export function probeOfficialAdmin({ context, jtPage, baseUrl, officialPath, admin, expected, shortcut = shortcutByName(jtPage) }) {
  return safe('Official administrator gate', async () => {
    check(context === jtPage.context(), 'JT and official administrator must share one browser context');
    const setup = target(baseUrl, officialPath);
    const before = await officialStorage(jtPage);
    const { page, navigation } = await safe('JT official shortcut navigation', () => openShortcut(context, jtPage, shortcut, setup));
    try {
      const preAuth = await officialStorage(page);
      const { token, serverId } = await safe('Independent administrator sign-in', () => login(page, setup, admin, true));
      check(serverId === expected.serverId, 'Independent official sign-in used the wrong server');
      // Start from the real stock menu, unless independent sign-in returned to its dashboard.
      await safe('Official dashboard identity', () => inspectDashboard(page, setup, expected, token, () => hashPath(page.url()) === dashboard
        ? page.reload({ waitUntil: 'domcontentloaded', timeout }) : stockDashboardLink(page)));
      const lazyScripts = new Set();
      const record = response => {
        const url = new URL(response.url());
        if (url.origin === setup.entry.origin && url.pathname.startsWith(`${setup.prefix}/web/`) &&
            response.ok() && response.request().resourceType() === 'script' &&
            /(?:javascript|ecmascript)/i.test(response.headers()['content-type'] ?? '')) lazyScripts.add(url.pathname);
      };
      page.on('response', record);
      try {
        await safe('Official lazy libraries subpage', () => inspectLibraries(page, setup, expected, token, async () => {
          const link = page.locator('a[href="#/dashboard/libraries"]:visible').first();
          if (!await link.isVisible()) {
            await page.locator('[aria-labelledby="server-subheader"]').getByText('Libraries', { exact: true }).first().click({ timeout });
          }
          await link.click({ timeout });
        }));
      } finally { page.off('response', record); }
      check(lazyScripts.size > 0, 'No successful same-prefix lazy JavaScript load was observed');
      // Record deep-link refresh separately; a working dashboard reload does not prove
      // that the official router keeps a lazy subpage on reload.
      let deepRefresh='not retained';
      await page.reload({waitUntil:'domcontentloaded',timeout});
      try {
        await page.getByText(expected.libraryNames[0],{exact:true}).filter({visible:true}).first().waitFor({timeout:3000});
        if(hashPath(page.url())===libraries && (await Promise.all(expected.libraryNames.map(n=>page.getByText(n,{exact:true}).filter({visible:true}).first().isVisible()))).every(Boolean))deepRefresh='library content retained';
      } catch { /* Continue to independently test the main dashboard. */ }
      navigation.assertClean();
      await safe('Official dashboard refresh', async () => {
        if(hashPath(page.url())!==dashboard){
          const dashboardLink=page.locator('a[href="#/dashboard"]:visible').first();
          if(await dashboardLink.isVisible())await dashboardLink.click({timeout});else await stockDashboardLink(page);
        }
        await page.waitForURL(url => hashPath(url) === dashboard, { timeout });
        await inspectDashboard(page, setup, expected, token, () => page.reload({ waitUntil: 'domcontentloaded', timeout }));
      });
      navigation.assertClean();
      const evidence = {
        shortcutOpenedStock: true, independentAdminSignIn: true, serverIdentityMatched: true,
        libraryCount: expected.libraryNames.length, lazyScriptResponses: lazyScripts.size, refreshWorked: true, deepRefresh,
        officialWorkerResponses: navigation.countWorkerResponses(), officialStorage: { beforeOpening: before, beforeSignIn: preAuth, afterAdminRefresh: await officialStorage(page) },
      };
      return {
        evidence,
        afterSwitch: assertJtLimited => safe('Official session after JT account switch', async () => {
          try {
            check(typeof assertJtLimited === 'function', 'JT limited identity and stale-data assertion is required');
            check(await assertJtLimited() !== false, 'JT limited identity or stale-data assertion failed');
            check(await shortcut.count() === 0, 'Limited JT account retained the dashboard shortcut');
            // A new privileged server response proves this is not leftover dashboard DOM.
            await inspectDashboard(page, setup, expected, token, () => page.reload({ waitUntil: 'domcontentloaded', timeout }));
            navigation.assertClean();
            return {
              jtLimitedVerified: true, separateOfficialLogoutNeeded: true, officialAdminStillAuthenticated: true,
              officialWorkerResponses: navigation.countWorkerResponses() - evidence.officialWorkerResponses,
              officialStorage: await officialStorage(page),
            };
          } finally { navigation.stop(); }
        }),
      };
    } catch (error) {
      navigation.stop();
      throw error;
    }
  });
}

// Use a separate context with no official admin login and an installed JT page signed in as B.
export function probeOfficialLimited({ context, jtPage, baseUrl, officialPath, limited, shortcut = shortcutByName(jtPage) }) {
  return safe('Official limited-account gate', async () => {
    check(context === jtPage.context(), 'JT and official limited check must share one browser context');
    check(await shortcut.count() === 0, 'Limited JT account exposed a dashboard shortcut');
    const setup = target(baseUrl, officialPath);
    const page = await context.newPage();
    const before = await officialStorage(jtPage);
    const navigation = watchNavigation(page, setup);
    try {
      const response = await page.goto(routeUrl(setup, dashboard), { waitUntil: 'domcontentloaded', timeout });
      check(response?.ok(), 'Direct official navigation did not load the installed client');
      // Login UI required; no active official admin.
      const { token, loginAuthorization } = await safe('Independent limited sign-in', () => login(page, setup, limited, false));
      check(/^MediaBrowser\s/i.test(loginAuthorization ?? '') && !/\bToken=/i.test(loginAuthorization), 'Missing official client authorization metadata');
      await page.goto(routeUrl(setup, dashboard), { waitUntil: 'domcontentloaded', timeout });
      await page.waitForURL(url => hashPath(url) !== dashboard, { timeout });
      await page.waitForURL(url => /^\/(?:home|login)(?:\/|$)/i.test(hashPath(url)), { timeout });
      check(!await page.getByText(/^Server name:?$/i).filter({ visible: true }).first().isVisible(),
        'Limited user reached privileged dashboard UI');
      // Read-only corroboration using the exact limited session issued to the official
      // browser. No privileged mutation and no dependency on stock storage internals.
      const status = await page.evaluate(async ({ url, authorization }) => (await fetch(url, {
        headers: { Authorization: authorization }, cache: 'no-store', redirect: 'error',
      })).status, { url: apiUrl(setup, virtualFolders), authorization: `${loginAuthorization}, Token="${token}"` });
      check(status === 403, `Expected official library privilege denial; got HTTP ${status}`);
      navigation.assertClean();
      return {
        shortcutAbsent: true, independentLimitedSignIn: true, directDashboardDenied: true,
        virtualFoldersStatus: status,
        officialWorkerResponses: navigation.countWorkerResponses(), officialStorage: { beforeOpening: before, afterDenial: await officialStorage(page) },
      };
    } finally {
      navigation.stop();
      await page.close();
    }
  });
}
