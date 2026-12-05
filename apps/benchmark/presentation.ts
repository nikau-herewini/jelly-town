import type { BenchRenderer, RouteDriver } from './contracts.ts';
import { id, ms, type Presentation } from './report.ts';
import reel from '../interaction-review/leader.mp4?url';

// Request fullscreen and native playback on the initiating click. No media before opt-in.
export async function screenReel(driver: RouteDriver, renderer: BenchRenderer, baseline: { callbacks: number; draws: number }): Promise<Presentation> {
  const screen = id('projection'), video = id<HTMLVideoElement>('reel');
  const work = () => renderer.stats().work;
  const initialIdleCallbacks = driver.idleCallbacks() - baseline.callbacks, initialDraws = work().draws - baseline.draws;
  if (initialIdleCallbacks < 2 || initialDraws < 2) throw Error('W4: no active optional drawing before fullscreen');
  if (!document.fullscreenEnabled || typeof video.requestVideoFrameCallback !== 'function') throw Error('W4: native fullscreen or frame observation unavailable');
  driver.stopIdle(); screen.hidden = false;
  let entries = 0, exits = 0, firstFrame = 0, firstTime = -1, lastFrame = 0, lastTime = -1, startupMs = 0, ticket = 0;
  const event = (e: Event) => { if (e.isTrusted) { if (document.fullscreenElement === screen) entries++; else if (!document.fullscreenElement) exits++; } };
  document.addEventListener('fullscreenchange', event);
  const start = performance.now();
  const frame: VideoFrameRequestCallback = (_, meta) => {
    if (firstTime === -1) { firstTime = meta.mediaTime; firstFrame = meta.presentedFrames; }
    if (!startupMs && meta.presentedFrames > firstFrame && meta.mediaTime > firstTime) startupMs = ms(performance.now() - start);
    lastTime = meta.mediaTime; lastFrame = meta.presentedFrames;
    ticket = video.requestVideoFrameCallback(frame);
  };
  async function wait(test: () => boolean, label: string, limit = 15000) {
    const since = performance.now();
    while (!test()) {
      if (document.hidden || video.error || performance.now() - since > limit) throw Error(`W4: ${label}`);
      await new Promise(done => setTimeout(done, 25));
    }
  }
  try {
    ticket = video.requestVideoFrameCallback(frame);
    const full = screen.requestFullscreen();
    video.src = reel; const playing = video.play();
    await Promise.all([full, playing]);
    await wait(() => entries === 1 && startupMs > 0, 'did not enter fullscreen with advancing frames');
    const source = video.currentSrc;
    await new Promise(done => setTimeout(done, 200));
    const before = work(), callbacks = driver.idleCallbacks(), since = performance.now(), fromTime = lastTime, fromFrame = lastFrame;
    await wait(() => lastTime - fromTime >= 2 && performance.now() - since >= 1100, 'two seconds of real fullscreen media did not advance');
    const after = work();
    const result: Presentation = { clip: 'original P05 10 s H.264/AAC leader, local HTTP only', startupMs, fullscreenEntries: entries, fullscreenExits: 0,
      readyState: video.readyState, initialIdleCallbacks, initialDraws, settledMs: ms(performance.now() - since), callbacks: driver.idleCallbacks() - callbacks,
      draws: after.draws - before.draws, uploads: after.uploads - before.uploads, advancedSeconds: ms(lastTime - fromTime), presentedFrames: lastFrame - fromFrame,
      sameVideo: id('reel') === video && screen.contains(video), sameSource: source !== '' && video.currentSrc === source, worldReturned: false, postReturnDraws: 0 };
    window.p04Report.presentation = result; // Keep the observations even if a subsequent gate fails.
    if (document.fullscreenElement !== screen || !result.sameVideo || !result.sameSource || result.callbacks || result.uploads || result.draws || result.presentedFrames <= 0) throw Error('W4: media ownership or optional fullscreen work changed');
    await document.exitFullscreen(); await wait(() => exits === 1, 'missing trusted fullscreen exit');
    result.fullscreenExits = exits;
    screen.hidden = true; driver.startIdle();
    await wait(() => work().draws - after.draws >= 2, 'world did not resume drawing');
    result.postReturnDraws = work().draws - after.draws; result.worldReturned = true;
    return result;
  } finally {
    driver.stopIdle(); video.cancelVideoFrameCallback(ticket); video.pause();
    if (document.fullscreenElement === screen) await document.exitFullscreen().catch(() => {});
    video.removeAttribute('src'); video.load(); screen.hidden = true;
    document.removeEventListener('fullscreenchange', event);
  }
}
