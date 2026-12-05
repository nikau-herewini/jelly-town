import { setTimeout as sleep } from 'node:timers/promises';
import { titles } from '../p01/lab-guard.mjs';
import { advance, counters, tid, video, wait } from './live-browser.mjs';
import { check, round } from './live-guard.mjs';
import { watchAndReturnToStreet } from './live-street.mjs';

const successful = r => r.status >= 200 && r.status < 300;
const compactUuid = s => s?.length === 32 && /^[0-9a-f]{32}$/i.test(s);
const dashedUuid = s => s?.length === 36 && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);
export function itemPathMatch(pathItem, reportedItem) {
  if (pathItem === reportedItem) return 'exact';
  const alternateFormats = (compactUuid(pathItem) && dashedUuid(reportedItem)) ||
    (dashedUuid(pathItem) && compactUuid(reportedItem));
  return alternateFormats && pathItem.replaceAll('-', '').toLowerCase() === reportedItem.replaceAll('-', '').toLowerCase()
    ? 'uuidFormatOnly' : 'mismatch';
}
export function playbackMark(h) {
  return { info: h.infoRequests.length, reqs: h.reportRequests.length, sources: h.log.sources.length,
    reports: h.log.reports.length, media: h.media.length, cleanup: h.log.cleanup.length };
}
export async function verifyPlayback(h, before, id, method, requirements = {}) {
  const { log, p } = h;
  await wait(async () => {
    await log.drain();
    return log.reports.slice(before.reports).some(r => r.kind === 'stop') &&
      (method !== 'Transcode' || log.cleanup.length > before.cleanup);
  }, 'no completed stop or encoding release report');
  const reports = log.reports.slice(before.reports), sources = log.sources.slice(before.sources);
  const start = reports[0], stop = reports.at(-1), setup = sources[0];
  check(h.infoRequests.length - before.info === 1 && setup && sources.length === 1 && setup.item === id &&
    setup.play && start?.kind === 'start' && start.source && setup.ids.includes(start.source) && start.paused === false &&
    stop?.kind === 'stop' && reports.filter(r => r.kind === 'start').length === 1 && reports.filter(r => r.kind === 'stop').length === 1 &&
    h.reportRequests.length - before.reqs === reports.length && reports.every(r => r.item === id && r.session === setup.play &&
      r.source === start.source && (r.kind === 'stop' || r.method === method) && Number.isSafeInteger(r.ticks) && r.ticks >= 0 && successful(r)),
  'negotiation or report tuple changed, duplicated, or failed');
  if (requirements.seek) check(reports.some(r => r.kind === 'progress' && r.paused === true && Math.abs(r.ticks / 1e7 - 90) <= 5) &&
    reports.some(r => r.kind === 'progress' && r.paused === false && r.ticks / 1e7 >= 90) && stop.ticks / 1e7 >= 90, 'pause, seek, resume or final progress was not reported');
  if (requirements.position != null) check(Math.abs(stop.ticks / 1e7 - requirements.position) <= 2, 'stop report did not match the final media time');
  const media = h.media.slice(before.media).filter(successful);
  const endpointCounts = requirements.diagnostics ?? {};
  for (const kind of ['direct', 'playlist', 'segment']) {
    const group = media.filter(r => r.kind === kind);
    endpointCounts[kind] = {
      successful: group.length,
      exactItem: group.filter(r => itemPathMatch(r.item, id) === 'exact').length,
      uuidFormatOnly: group.filter(r => itemPathMatch(r.item, id) === 'uuidFormatOnly').length,
      itemMismatch: group.filter(r => itemPathMatch(r.item, id) === 'mismatch').length,
      sourceExact: group.filter(r => r.source === start.source).length,
      sourceAbsent: group.filter(r => r.source === undefined).length,
      sourceMismatch: group.filter(r => r.source !== undefined && r.source !== start.source).length,
      sessionExact: group.filter(r => r.session === setup.play).length,
      sessionAbsent: group.filter(r => r.session === undefined).length,
      sessionMismatch: group.filter(r => r.session !== undefined && r.session !== setup.play).length,
      headerAuth: group.filter(r => r.auth).length,
      urlKey: group.filter(r => r.nativeKey).length,
    };
  }
  check(media.every(r => itemPathMatch(r.item, id) !== 'mismatch' &&
    (r.session === undefined || r.session === setup.play) && (r.source === undefined || r.source === start.source)),
  'media request did not match the selected item/source/session');
  const pairedHls = r => r.auth && !r.nativeKey && r.source === start.source && r.session === setup.play;
  const direct = media.filter(r => r.kind === 'direct' && r.nativeKey && r.source === start.source);
  const playlists = media.filter(r => r.kind === 'playlist' && pairedHls(r));
  const segments = media.filter(r => r.kind === 'segment' && pairedHls(r));
  const uniqueSegments = new Set(segments.map(r => r.path)).size;
  if (method === 'Transcode') {
    check(media.every(r => r.kind !== 'direct' && pairedHls(r)) && playlists.length > 0 && uniqueSegments >= (requirements.seek ? 2 : 1),
      'missing authenticated, correlated HLS playlists or segments');
    check(log.cleanup.slice(before.cleanup).filter(r => r.play === setup.play && successful(r)).length === 1, 'no accepted encoding release for this session');
  } else check(direct.length > 0 && !playlists.length && !segments.length, 'expected native Direct media delivery');
  return { method, tupleMatched: true, negotiations: 1, reports: reports.map(r => ({ kind: r.kind, seconds: round(r.ticks / 1e7), paused: r.paused ?? null, status: r.status })),
    directResponses: direct.length, playlistResponses: playlists.length, uniqueSegments, stopSeconds: round(stop.ticks / 1e7),
    rendererAtStop: (await counters(p)).backend };
}

export async function playControl(p) {
  if (await tid(p, 'play').isVisible()) return tid(p, 'play');
  return tid(p, 'resume');
}
export async function openRow(p, id) {
  if (!(await tid(p, 'row-' + id).isVisible())) {
    await tid(p, 'directory').click();
  }
  await tid(p, 'row-' + id).click();
  await tid(p, 'details').waitFor();
}

const kept = s => s && s.sameElement && s.sameSource && !s.emptied && !s.error;
async function fullscreenEvent(p, field, baseline, output) {
  output[field] = 0;
  await wait(async () => {
    output[field] = (await counters(p))[field] - baseline[field];
    return output[field] === 1;
  }, `trusted ${field === 'fullscreenEnter' ? 'fullscreen entry' : 'fullscreen exit'} event missing or duplicated`, 3500);
}
export async function healthyContinuity(h, ids, id, output) {
  const { p } = h;
  let before, end;
  await watchAndReturnToStreet(h, ids, id, async () => {
    before = playbackMark(h);
    output.stage = 'healthy-initial-decode';
    await (await playControl(p)).click();
    output.initial = await advance(p, 3);
    const initial = await video(p, true), first = await counters(p);
    const events = output.fullscreenEvents = {};
    output.stage = 'healthy-fullscreen';
    await tid(p, 'fullscreen').click();
    await wait(async () => (await video(p))?.fullscreen, 'healthy video did not enter real fullscreen');
    await fullscreenEvent(p, 'fullscreenEnter', first, events);
    const inside = await video(p);
    check(kept(inside) && inside.time >= initial.time - 0.2 && inside.frames >= initial.frames, 'healthy fullscreen entry reset the player');
    output.inFullscreen = await advance(p, 1);
    // This is the pointer-based presentation trial, not the keyboard-only entry test.
    // Exercise the native video control and observe its actual volume, not audible SPL.
    const videoControl = p.locator('video');
    const originalVolume = await videoControl.evaluate(v => v.volume);
    await videoControl.focus();
    await p.keyboard.press('ArrowDown');
    await wait(async () => (await videoControl.evaluate(v => v.volume)) < originalVolume, 'native video volume did not decrease');
    const quieter = await videoControl.evaluate(v => v.volume);
    await p.keyboard.press('ArrowUp');
    await wait(async () => Math.abs((await videoControl.evaluate(v => v.volume)) - originalVolume) < 0.001, 'native video volume did not return');
    output.nativeVolume = { original: originalVolume, decreased: round(quieter), restored: true, audioOutputMeasured: false };
    const beforeExit = await video(p);
    check(kept(beforeExit) && beforeExit.fullscreen, 'healthy player left fullscreen or lost its source');
    await tid(p, 'fullscreen').click();
    await wait(async () => { const s = await video(p); return kept(s) && !s.fullscreen && s.playing && s.time >= beforeExit.time - 0.2 && s.frames >= beforeExit.frames; },
      'healthy fullscreen exit reset the player');
    await fullscreenEvent(p, 'fullscreenExit', first, events);
    output.afterFullscreen = await advance(p, 1);
    end = await video(p);
    const last = await counters(p);
    check(kept(end) && last.fullscreenEnter - first.fullscreenEnter === 1 && last.fullscreenExit - first.fullscreenExit === 1 &&
      last.contextHealthy && last.loss === first.loss,
      'trusted fullscreen events or continuity without context loss were not observed');
    output.fullscreenKeptVideoAndSource = true;
    output.stage = 'healthy-normal-stop';
    await tid(p, 'stop').click();
  }, output);
  output.stage = 'healthy-report-tuples';
  output.playback = await verifyPlayback(h, before, id, 'DirectPlay', { position: end.time, diagnostics: output.mediaCorrelation = {} });
}
export async function continuity(h, open, id, method, oracle, details) {
  const { p, log } = h;
  details.stage = 'spatial-entry';
  details.entry = await open();
  const before = playbackMark(h);
  details.stage = 'initial-decode';
  await (await playControl(p)).click();
  details.initial = await advance(p, 5);
  check(await tid(p, 'stop').isEnabled(), 'stop control did not become usable');
  const healthy = await counters(p);
  check(healthy.created > 0 && healthy.contextHealthy && healthy.draws > 0 && healthy.callbacks > 0, 'real world counters did not start');
  details.worldBaseline = { backend: healthy.backend, callbacks: healthy.callbacks, draws: healthy.draws, uploads: healthy.uploads };
  const initial = await video(p, true), events = details.fullscreenEvents = {};
  details.stage = 'fullscreen';
  await tid(p, 'fullscreen').click();
  await wait(async () => (await video(p))?.fullscreen, 'browser did not enter actual video fullscreen');
  await fullscreenEvent(p, 'fullscreenEnter', healthy, events);
  let current = await video(p);
  check(kept(current) && current.time >= initial.time - 0.2, 'fullscreen reset or replaced the player');
  await sleep(350);
  const start = performance.now(), a = await counters(p);
  await sleep(1100);
  const b = await counters(p);
  details.settledFullscreen = { milliseconds: Math.floor(performance.now() - start), callbacks: b.callbacks - a.callbacks, draws: b.draws - a.draws, uploads: b.uploads - a.uploads };
  check(details.settledFullscreen.milliseconds >= 1000 && details.settledFullscreen.callbacks === 0 && details.settledFullscreen.draws === 0 && details.settledFullscreen.uploads === 0,
    'optional world work continued in settled fullscreen');
  // Invoke native controls on the same real media element; do not substitute a player.
  await p.locator('video').evaluate(v => { v.pause(); v.currentTime = 90; });
  await wait(async () => { const s = await video(p); return kept(s) && s.fullscreen && !s.playing && !s.seeking && Math.abs(s.time - 90) <= 5; }, 'native fullscreen pause and seek failed');
  current = await video(p);
  details.seek = { targetSeconds: 90, observedSeconds: round(current.time) };
  await p.locator('video').evaluate(v => { void v.play().catch(() => {}); });
  await advance(p, 0.5);
  const preExit = await video(p);
  await p.evaluate(() => document.exitFullscreen());
  await wait(async () => { const s = await video(p); return kept(s) && !s.fullscreen && s.playing && s.time >= preExit.time - 0.2; }, 'fullscreen exit reset or replaced the player');
  await fullscreenEvent(p, 'fullscreenExit', healthy, events);
  check(h.infoRequests.length - before.info === 1 && log.reports.slice(before.reports).filter(r => r.kind === 'start').length === 1,
    'fullscreen triggered a second negotiation or start');
  details.stage = 'real-context-loss';
  const preLoss = await video(p);
  check(preLoss?.playing && await p.evaluate(() => window.p05Observation.lose()), 'real WEBGL_lose_context was unavailable during playback');
  await wait(async () => { const s = await counters(p); return s.loss > healthy.loss && !s.contextHealthy; }, 'genuine WebGL context-loss event was not observed');
  const postLoss = await video(p);
  check(kept(postLoss) && postLoss.time >= preLoss.time - 0.2 && postLoss.frames >= preLoss.frames, 'context loss reset media time or frames');
  details.afterLoss = await advance(p, 2);
  check(kept(await video(p)) && await tid(p, 'fullscreen').isEnabled() && await tid(p, 'stop').isEnabled(), 'context loss replaced video or disabled controls');
  await wait(async () => {
    await log.drain();
    return log.reports.slice(before.reports).some(r => r.kind === 'progress' && r.paused === false && r.ticks / 1e7 >= 90);
  }, 'no accepted progress after resuming from the seek');
  details.stage = 'report-tuples-and-stock';
  const firstEnd = await video(p);
  check(kept(firstEnd), 'player reset before stop');
  await tid(p, 'stop').click();
  details.firstPlayback = await verifyPlayback(h, before, id, method,
    { seek: true, position: firstEnd.time, diagnostics: details.firstMediaCorrelation = {} });
  await tid(p, 'details').waitFor();
  await p.keyboard.press('Escape');
  await tid(p, 'row-' + id).waitFor();
  check(await tid(p, 'row-' + id).evaluate(node => node === document.activeElement) && !await tid(p, 'street').count(),
    'post-loss Back did not return to the permitted directory row');
  details.returnedAfterLoss = true;
  const title = method === 'DirectPlay' ? titles[0] : titles[1];
  const saved = await oracle.details(title);
  const savedSeconds = saved?.PlaybackPositionTicks / 1e7;
  details.saved = { stockDetailsSeconds: round(savedSeconds) };
  check(Math.abs(savedSeconds - details.firstPlayback.stopSeconds) <= 5, 'fresh stock details did not corroborate the saved position');
  // Reload the app so resumption cannot be satisfied by a local in-memory position.
  details.stage = 'fresh-resume';
  await h.reopen();
  await openRow(p, id);
  const resume = playbackMark(h);
  await tid(p, 'resume').click();
  await wait(async () => { const s = await video(p); return s && s.playing && !s.seeking && s.frames > 0 && s.time > 1; }, 'real saved-position resume did not play', 30_000);
  const resumed = await video(p);
  details.saved.reopenedVideoSeconds = round(resumed.time);
  details.saved.deltaSeconds = round(Math.abs(resumed.time - savedSeconds));
  check(details.saved.deltaSeconds <= 5, 'reopened playback did not resume within five seconds');
  const resumedEnd = await advance(p, 2);
  details.saved.frames = resumedEnd.frames;
  await tid(p, 'stop').click();
  details.resumedPlayback = await verifyPlayback(h, resume, id, method, { diagnostics: details.resumedMediaCorrelation = {} });
  // An accepted server stop can precede the refreshed directory and React commit.
  // Do not let teardown mistake a control that is about to disappear for a live player.
  details.stage = 'resumed-stop-return';
  await wait(async () => !await tid(p, 'stop').isVisible() && await tid(p, 'details').isVisible() &&
    await p.evaluate(() => document.activeElement?.id === 'film-title') && (await p.locator('#film-title').innerText()) === title,
  'resumed stop did not restore the selected details and visible title focus');
  details.resumedStopReturned = true;
  delete details.stage;
}
