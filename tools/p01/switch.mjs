// Gate 3 account-isolation probe against the real server.
//
// In one browser context: hold a real A-exclusive poster response and a real
// A catalogue page response (captured upstream with route.fetch maxRedirects:0),
// sign out A online, sign in B in place, then release both held responses and
// prove zero A rows/images/details/player/late publications.
//
// Evidence is allowlisted counts only: no item/source/session IDs, no headers,
// no URLs, no bodies. Throws a safe assertion Error on failure.

import { setTimeout as sleep } from 'node:timers/promises';

export async function switchTest({ app, login, signout, truth, wait, check }) {
  const h = await app();
  try { return await exercise(h, {login, signout, truth, wait, check}); } finally { await h.c.close(); }
}

async function exercise(h, {login, signout, truth, wait, check}) {
  const {pg} = h;
  const aOnlyTitles = [...truth.a.keys()].filter((t) => !truth.b.has(t));
  check(aOnlyTitles.length === 1, 'expected exactly one A-exclusive title');
  const restrictedTitle = aOnlyTitles[0];
  const restrictedId = truth.a.get(restrictedTitle);
  const bIds = new Set(truth.b.values());
  const firstTitle = 'P01 Direct';

  // A session, first page rendered.
  await login(h, 'a');
  await wait(async () => (await pg.locator('[data-testid^="movie-row-"]').count()) > 0, 'A catalogue did not render');

  // Selected-details state before the switch.
  await pg.getByTestId(`movie-select-${truth.a.get(firstTitle)}`).click();
  await pg.getByTestId('details').waitFor();

  // Hold one real A-exclusive poster and one real A catalogue page.
  const held = [];
  let holdRestrictedPoster = true;
  let holdPage = false;
  const posterRe = /^\/Items\/[^/]+\/Images\/Primary$/;

  await pg.route((url) => {
    const p = new URL(url).pathname;
    return p === '/Items' || posterRe.test(p);
  }, async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/Items') {
      if (!holdPage) return route.continue();
      holdPage = false;
    } else if (posterRe.test(p)) {
      const id = p.split('/')[2];
      if (!(id === restrictedId && holdRestrictedPoster)) return route.continue();
      holdRestrictedPoster = false;
    } else {
      return route.continue();
    }
    let response;
    try {
      response = await route.fetch({ maxRedirects: 0 });
    } catch {
      return route.abort('failed');
    }
    held.push({ route, response, kind: p === '/Items' ? 'page' : 'poster', status: response.status() });
    // Do not fulfill/continue: the request stays held until after the switch.
  });

  // Advance A to the last page, which renders the A-exclusive row and fires its
  // poster request. Page size is 1 and A has four name-sorted items.
  await wait(async () => {
    const next = pg.getByTestId('pager-next');
    if (await next.isEnabled()) await next.click();
    return held.some((x) => x.kind === 'poster');
  }, 'A-exclusive poster hold was not reached', 15000);

  // Return to the penultimate page. Hold a second real request for A's last
  // page so the page payload, like the poster, is discriminating against B.
  await pg.getByTestId('pager-prev').click();
  await pg.getByTestId(`movie-row-${truth.a.get('P01 No Poster')}`).waitFor();
  holdPage = true;
  await pg.getByTestId('pager-next').click();
  await wait(() => held.some((x) => x.kind === 'page'), 'A catalogue page hold was not reached', 8000);

  check(held.length === 2, 'both A holds were not reached before the switch');
  check(held.every((x) => x.status === 200), 'held upstream responses were not HTTP 200');

  check((await held.find(x=>x.kind==='page').response.json()).Items?.[0]?.Id===restrictedId,'Held page did not contain A-exclusive payload');
  // Observe post-switch DOM additions (rows/details only; the video host is
  // always mounted once a session exists, so it is checked separately below).
  await pg.evaluate((rid) => {
    window.__p01Switch = { rows: 0, aRows: 0, details: 0 };
    const mo = new MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          const tid = n.getAttribute ? n.getAttribute('data-testid') : null;
          if (tid && tid.startsWith('movie-row-')) {
            window.__p01Switch.rows += 1;
            if (tid === `movie-row-${rid}`) window.__p01Switch.aRows += 1;
          } else if (tid === 'details') {
            window.__p01Switch.details += 1;
          }
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
    window.__p01SwitchMo = mo;
  }, restrictedId);

  // Online logout must be HTTP 204.
  const logoutResp = pg.waitForResponse(
    (r) => new URL(r.url()).pathname === '/Sessions/Logout' && r.request().method() === 'POST',
    { timeout: 10000 },
  );
  await signout(h);
  const logoutStatus = (await logoutResp).status();
  check(logoutStatus === 204, `online logout was not HTTP 204 (got ${logoutStatus})`);

  // Authenticate B in the same context/page.
  await login(h, 'b');
  await wait(async () => (await pg.locator('[data-testid^="movie-row-"]').count()) > 0, 'B catalogue did not render');

  // Release A's held responses now that B is active. A fulfilled-into-aborted
  // request is the expected fence; a delivered-but-ignored one is also valid.
  let delivered = 0;
  let aborted = 0;
  for (const x of held) {
    try {
      await x.route.fulfill({ response: x.response });
      delivered += 1;
    } catch {
      aborted += 1;
    }
  }

  // Settle.
  await h.log.drain().catch(() => {});
  await sleep(500);

  const rows = await pg.locator('[data-testid^="movie-row-"]').evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute('data-testid')),
  );
  const forbiddenRows = rows.filter((t) => !bIds.has(t.slice('movie-row-'.length)));
  const restrictedRows = await pg.getByTestId(`movie-row-${restrictedId}`).count();
  const detailsCount = await pg.getByTestId('details').count();
  const restrictedPosterCount = await pg.getByAltText(`Poster for ${restrictedTitle}`).count();
  const listText = await pg.getByTestId('movie-list').innerText();
  const mut = await pg.evaluate(() => window.__p01Switch);
  const playerState = await pg.evaluate(() => {
    const v = document.querySelector('video');
    const host = document.querySelector('[data-testid="video-host"]');
    return {
      active: host ? host.getAttribute('aria-hidden') !== 'true' : false,
      hasSrc: !!(v && v.src),
    };
  });

  check(forbiddenRows.length === 0, 'non-B rows visible after switch');
  check(restrictedRows === 0, 'A-exclusive row visible after switch');
  check(restrictedPosterCount === 0, 'A-exclusive poster image visible after switch');
  check(detailsCount === 0, 'details panel visible after switch');
  check(!playerState.active && !playerState.hasSrc, 'player intent visible after switch');
  check(listText.includes(firstTitle), 'B first page was not preserved after release');
  check(mut.aRows === 0, 'late A row publication observed');
  check(mut.details === 0, 'late details publication observed');

  // Final settle and re-check for anything late.
  await sleep(400);
  await h.log.drain().catch(() => {});
  const lateRows = await pg.locator('[data-testid^="movie-row-"]').evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute('data-testid')),
  );
  const lateForbidden = lateRows.filter((t) => !bIds.has(t.slice('movie-row-'.length)));
  const lateRestricted = await pg.getByTestId(`movie-row-${restrictedId}`).count();
  const lateDetails = await pg.getByTestId('details').count();
  const finalMut = await pg.evaluate(() => window.__p01Switch);
  check(lateForbidden.length === 0, 'late non-B rows after settle');
  check(lateRestricted === 0, 'late A-exclusive row after settle');
  check(lateDetails === 0, 'late details after settle');
  check(finalMut.aRows === 0, 'late A row mutation after settle');

  return {
    heldReached: held.length,
    logoutHttpStatus: logoutStatus,
    releasedFulfilled: delivered,
    releasedAborted: aborted,
    bRowsAfterSwitch: rows.length,
    forbiddenRowsAfterSwitch: forbiddenRows.length,
    aRowsAfterSwitch: restrictedRows,
    aPosterImagesAfterSwitch: restrictedPosterCount,
    aDetailsAfterSwitch: detailsCount,
    aPlayerAfterSwitch: playerState.active || playerState.hasSrc ? 1 : 0,
    lateARowMutations: finalMut.aRows,
    lateDetailsMutations: finalMut.details,
  };
}
