// Subtitle cue loading: one safe, bounded, authorised fetch of the adapter's
// chosen subtitleUrl. Parsing stays DOM-free so it can be tested in isolation.
import { MediaError, type Plan } from '../media/contracts';
import { decodeText, guardDestination, readBounded, sameInstallationOrigin } from './net';

export type SubtitleCue = { start: number; end: number; text: string };

// Only a confirmed response from the guarded fetch can produce this error.
export class SubtitleAccessError extends MediaError {
  constructor(override readonly code: 'invalid' | 'denied') { super(code); }
}

const MAX_SUBTITLE_BYTES = 2 * 1024 * 1024;
const MAX_CUES = 2000;
const MAX_CUE_TEXT = 10_000;

export async function loadSubtitleCues(
  plan: Plan,
  allowedOrigin: string,
  signal: AbortSignal,
): Promise<SubtitleCue[]> {
  if (!plan.subtitleUrl) return [];
  const url = guardDestination(plan.subtitleUrl, allowedOrigin);

  const request = plan.mediaRequest(url, {
    method: 'GET',
    headers: {},
    signal,
    redirect: 'error',
  });
  const response = await fetch(request);
  signal.throwIfAborted();
  if (response.redirected || (response.url && !sameInstallationOrigin(response.url, allowedOrigin))) {
    throw new MediaError('unsafe');
  }
  if (response.status === 401) throw new SubtitleAccessError('invalid');
  if (response.status === 403) throw new SubtitleAccessError('denied');
  if (!response.ok) {
    throw new Error(`subtitle request failed (HTTP ${response.status})`);
  }
  const buffer = await readBounded(response, MAX_SUBTITLE_BYTES);
  return parseSubtitleText(decodeText(buffer));
}

function parseTimestamp(raw: string): number | null {
  const value = raw.trim();
  let match = /^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/.exec(value);
  if (match) {
    return (
      Number(match[1]) * 3600 +
      Number(match[2]) * 60 +
      Number(match[3]) +
      Number(match[4].padEnd(3, '0')) / 1000
    );
  }
  match = /^(\d{1,2}):(\d{2})[,.](\d{1,3})$/.exec(value);
  if (match) {
    return Number(match[1]) * 60 + Number(match[2]) + Number(match[3].padEnd(3, '0')) / 1000;
  }
  match = /^(\d+(?:\.\d+)?)$/.exec(value);
  if (match) {
    return Number(match[1]);
  }
  return null;
}

export function parseSubtitleText(text: string): SubtitleCue[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const cues: SubtitleCue[] = [];
  let i = 0;

  // Optional WEBVTT header.
  if (lines[0]?.trim().startsWith('WEBVTT')) i = 1;

  while (i < lines.length) {
    const line = lines[i].trim();
    const arrow = line.indexOf('-->');
    if (arrow >= 0) {
      const start = parseTimestamp(line.slice(0, arrow));
      const after = line.slice(arrow + 3).trim().split(/\s+/)[0];
      const end = parseTimestamp(after);
      if (start !== null && end !== null && end >= start) {
        const textLines: string[] = [];
        i += 1;
        while (i < lines.length && lines[i].trim() !== '') {
          textLines.push(lines[i].trim());
          i += 1;
        }
        const cueText = textLines.join('\n').trim().slice(0, MAX_CUE_TEXT);
        if (cueText) {
          cues.push({ start, end, text: cueText });
          if (cues.length >= MAX_CUES) break;
        }
      }
    }
    i += 1;
  }
  return cues;
}
