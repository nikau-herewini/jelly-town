// Read-only semantic oracle (apart from its own temporary sign-in/sign-out).
import { createHash, randomUUID } from 'node:crypto';
import { names, titles } from '../p01/lab-guard.mjs';
export function check(ok, msg) {
  if (!ok) {
    const e = Error(msg);
    e.safe = true;
    throw e;
  }
}
export const digest = (data) => createHash('sha256').update(data).digest('hex');
export async function snapshot(lab) {
  await lab.verify();
  const groups = ['Shared', 'Restricted', 'Empty'].map((n) => 'P01 ' + n + ' Library');
  const canonical = {},
    summary = {};
  async function as(role, fn) {
    const device = randomUUID(),
      base = lab.address();
    let token = '';
    async function request(path, method = 'GET', body) {
      check(/^\/[A-Za-z]/.test(path), 'Unexpected control route');
      const r = await fetch(base + path, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
        headers: {
          Authorization:
            `MediaBrowser Client="P06 Lab Control", Version="1", Device="Disposable", DeviceId="${device}"` +
            (token ? `, Token="${token}"` : ''),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      check(r.ok, 'Control request failed: ' + r.status);
      return r.status === 204 ? null : r.json();
    }
    const auth = await request('/Users/AuthenticateByName', 'POST', {
      Username: names[role],
      Pw: lab.state.passwords[role],
    });
    token = auth.AccessToken;
    check(
      token &&
        auth.User?.Name === names[role] &&
        !!auth.User.Policy?.IsAdministrator === (role === 'admin'),
      'Wrong control principal',
    );
    try {
      return await fn(request);
    } finally {
      await request('/Sessions/Logout', 'POST');
    }
  }
  await as('admin', async (req) => {
    const users = await req('/Users'),
      lib = await req('/Library/VirtualFolders'),
      config = await req('/System/Configuration');
    check(
      users.length === 4 &&
        [...users.map((x) => x.Name)].sort().join() === Object.values(names).sort().join(),
      'Unexpected synthetic accounts',
    );
    check(
      lib
        .map((x) => x.Name)
        .sort()
        .join() === groups.slice().sort().join(),
      'Unexpected synthetic libraries',
    );
    canonical.users = users
      .map((u) => [
        u.Id,
        u.Name,
        u.Policy.IsAdministrator,
        u.Policy.IsDisabled,
        u.Policy.EnableAllFolders,
        u.Policy.EnabledFolders.slice().sort(),
        u.Policy.EnableMediaPlayback,
        u.Policy.EnableVideoPlaybackTranscoding,
      ])
      .sort();
    canonical.libraries = lib
      .map((l) => [l.Name, l.ItemId, l.CollectionType, l.Locations.slice().sort()])
      .sort();
    canonical.config = [
      config.ServerName,
      config.UICulture,
      config.MinResumeDurationSeconds,
      config.MinResumePct,
      config.MaxResumePct,
    ];
    check(config.ServerName === lab.state.serverName, 'Configuration identity changed');
    summary.accounts = users.length;
    summary.libraries = lib.length;
    summary.libraryIds = lib.filter((l) => typeof l.ItemId === 'string' && l.ItemId.length > 0).length;
  });
  for (const [role, count] of [
    ['a', 4],
    ['b', 3],
    ['empty', 0],
  ])
    await as(role, async (req) => {
      const rows = (await req('/Items?Recursive=true&IncludeItemTypes=Movie')).Items;
      check(
        rows.length === count &&
          rows
            .map((x) => x.Name)
            .sort()
            .join() === titles.slice(0, count).sort().join(),
        'Synthetic account projection changed',
      );
      canonical[role] = rows
        .map((i) => [
          i.Id,
          i.Name,
          i.Type,
          i.RunTimeTicks,
          ...(role === 'b' && i.Name === titles[1]
            ? []
            : [i.UserData?.Played, i.UserData?.PlaybackPositionTicks]),
        ])
        .sort();
      summary[role] = count;
      if (role === 'a') {
        summary.readerAFirstMovieWatched =
          rows.find((i) => i.Name === titles[0])?.UserData?.Played === true;
        const ticks = rows.find((i) => i.Name === titles[1])?.UserData?.PlaybackPositionTicks;
        summary.readerASecondMovieResumeSeconds = typeof ticks === 'number' ? ticks / 1e7 : null;
      }
    });
  // The comparison includes IDs privately. Return only aggregate observations and an irreversible digest.
  return { ...summary, digest: digest(JSON.stringify(canonical)) };
}
