import { resumeAndTracks } from '../p01/tracks.mjs';
import { advance, tid, video, wait } from '../p05/live-browser.mjs';
import { playbackMark, verifyPlayback } from '../p05/live-media.mjs';
import { check, round } from '../p05/live-guard.mjs';

const ok = status => status >= 200 && status < 300;
const cleanupRequests = log => log.requests.filter(r => r.method === 'DELETE' && r.route.toLowerCase() === '/videos/activeencodings').length;
const counts = h => ({ info: h.infoRequests.length, reports: h.reportRequests.length,
  cleanup: cleanupRequests(h.log), subtitles: h.subtitleRequests.length });

async function checkReplacements(h, mark, id, saved, ends, out) {
  const { log } = h;
  const expected = 4; // Resume, second audio, subtitle On, subtitle Off.
  await wait(async () => {
    await log.drain();
    return log.reports.slice(mark.reports).filter(r => r.kind === 'stop').length >= expected && log.cleanup.length - mark.cleanup >= expected;
  }, 'track sessions did not all stop and release encoders before logout', 15_000);
  const reports = log.reports.slice(mark.reports), sources = log.sources.slice(mark.sources);
  const cleanup = log.cleanup.slice(mark.cleanup), reqs = h.reportRequests.slice(mark.reqs), infos = h.infoRequests.slice(mark.info);
  const media = h.media.slice(mark.media), starts = reports.filter(r => r.kind === 'start');
  const sessions = new Set(starts.map(r => r.session));
  check(starts.length === expected && sessions.size === expected && sources.length === expected && infos.length === expected &&
    cleanup.length === expected && cleanupRequests(log) === expected && reqs.length === reports.length &&
    media.every(m => !ok(m.status) || sessions.has(m.session)), 'unexpected negotiation, report, media or cleanup count during track changes');

  let previousEnd = saved, offset = 0;
  const position = [];
  for (const [i, start] of starts.entries()) {
    const matches = r => r.session === start.session;
    const group = reports.filter(matches), requests = reqs.slice(offset, offset + group.length);
    check(group.every((r, n) => r === reports[offset + n] && requests[n].postDataJSON()?.PlaySessionId === start.session &&
      new URL(requests[n].url()).pathname.split('/').at(-1).toLowerCase() === ({ start: 'playing', progress: 'progress', stop: 'stopped' })[r.kind]),
    'track replacement reports were not ordered on one session at a time');
    offset += group.length;
    check(sources[i].play === start.session && cleanup[i].play === start.session && ok(cleanup[i].status),
      'track replacement did not match an accepted encoder release');
    const current = { ...h, log: { ...log, sources: [sources[i]], reports: group, cleanup: [cleanup[i]] },
      infoRequests: [infos[i]], reportRequests: requests, media: media.filter(matches) };
    const result = await verifyPlayback(current, { info: 0, reqs: 0, sources: 0, reports: 0, media: 0, cleanup: 0 }, id, 'Transcode', { position: ends[i] });
    const choiceSeconds = requests[0].postDataJSON()?.PlaybackStartTimeTicks / 1e7;
    const startSeconds = start.ticks / 1e7;
    check(Math.abs(choiceSeconds - previousEnd) <= 5 && Math.abs(startSeconds - previousEnd) <= 5 && result.stopSeconds >= startSeconds - 0.25,
      'a track session restarted the absolute media timeline');
    previousEnd = result.stopSeconds;
    position.push({ startSeconds: round(startSeconds), stopSeconds: result.stopSeconds });
  }
  check(offset === reports.length, 'unmatched report outside the track sessions');
  const subtitle = h.subtitleRequests[0];
  check(h.subtitleRequests.length === 1 && subtitle.play === starts[2].session && subtitle.source === starts[2].source &&
    ok((await subtitle.req.response())?.status()), 'subtitle was not fetched with the selected session and source before Off');
  Object.assign(out, { acceptedStarts: starts.length, acceptedReplacementStarts: starts.length - 1,
    acceptedStops: position.length, acceptedEncodingReleases: cleanup.length, acceptedSubtitleReads: 1, position });
}

export async function measureTracks(h, { id, title, saved, out }) {
  const { p } = h, mark = playbackMark(h), ends = [], stats = {};
  const sample = async () => {
    const s = await video(p);
    check(s && s.playing && !s.error && !s.seeking && s.rate === 1 && s.frames > 0, 'no active decoded video during track choice');
    return s.time;
  };
  out.measurements = { stockSavedSeconds: round(saved) };
  const measures = out.measurements;
  let selectedCue;
  await resumeAndTracks({ h: { pg: p, log: h.log }, title, method: 'Transcode', openItem: async () => {},
    knownStop: saved, check, wait, stats, async capture(locator, name) {
      // No screenshots in B. At the point before P01 selects Off, observe a live decoded cue.
      if (name !== 'selected-subtitle.png') return;
      const decoded = await advance(p, 0.5);
      measures.subtitleDecodedFrames = decoded.frames;
      await wait(async () => {
        selectedCue = await locator.evaluate(v => {
          if (v.paused || v.ended || v.error || v.seeking || v.playbackRate !== 1) return null;
          const seconds = v.currentTime, index = Math.floor(seconds / 5);
          return [...v.textTracks].some(t => t.mode === 'showing' && [...(t.activeCues ?? [])].some(c =>
            c.text === `P01 cue ${index}` && c.startTime <= seconds && seconds < c.endTime)) ? { seconds, index } : null;
        });
        return selectedCue !== null;
      }, 'no matching synthetic cue on the advancing video');
    }, async test(name, body) {
      if (name.startsWith('app-resume-')) {
        out.stage = 'track-resume';
        const resumed = await body();
        measures.resumedSeconds = round(resumed.positionSeconds);
        await advance(p, 1);
      } else if (name === 'audio-selection') {
        out.stage = 'decoded-audio-choice';
        const audio = await body();
        measures.defaultAudioHz = audio.beforeHz;
        measures.selectedAudioHz = audio.afterHz;
        measures.audioBeforeSeconds = round(audio.fromSeconds);
        measures.audioAfterSeconds = round(audio.toSeconds);
        ends.push(audio.fromSeconds);
        await advance(p, 1);
      } else {
        check(name === 'subtitle-selection', 'unexpected track probe');
        out.stage = 'timed-subtitle-choice-and-off';
        const before = await sample();
        await body();
        check(selectedCue && Math.abs(selectedCue.seconds - before) <= 5, 'subtitle selection reset the live media timeline');
        const offDecode = await advance(p, 1);
        const off = await sample();
        check(off >= selectedCue.seconds - 0.25 && off - selectedCue.seconds <= 5 && await p.locator('video').evaluate(v =>
          [...v.textTracks].every(t => t.mode !== 'showing')), 'subtitle Off reset the timeline or left a track showing');
        Object.assign(measures, { cueIndex: selectedCue.index, subtitleBeforeSeconds: round(before), selectedCueSeconds: round(selectedCue.seconds),
          offSeconds: round(off), offDecodedFrames: offDecode.frames, subtitlesOff: true });
        ends.push(before, selectedCue.seconds, off);
        await tid(p, 'stop').waitFor();
      }
      return true;
    } });
  out.stage = 'track-stop-and-encoder-release';
  await tid(p, 'stop').waitFor({ state: 'hidden' });
  await tid(p, 'details').getByRole('heading', { name: title, exact: true }).waitFor();
  await checkReplacements(h, mark, id, saved, ends, measures);
  return counts(h);
}

export function trackTrafficUnchanged(h, before) {
  return Object.entries(counts(h)).every(([name, count]) => count === before[name]);
}
