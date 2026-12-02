// Fail-closed helpers shared by the HLS loader and the subtitle loader.
// Everything here validates a destination before a byte is fetched and never
// logs URLs, headers or credentials.
import { MediaError } from '../media/contracts';

export function sameInstallationOrigin(raw: string, allowedOrigin: string): boolean {
  try {
    const url = new URL(raw);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === allowedOrigin;
  } catch {
    return false;
  }
}

// Return a canonical same-installation URL, or throw MediaError('unsafe').
// Fragments are removed: they must never change the fetch destination.
export function guardDestination(raw: string, allowedOrigin: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new MediaError('unsafe');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new MediaError('unsafe');
  }
  url.hash = '';
  if (url.origin !== allowedOrigin) {
    throw new MediaError('unsafe');
  }
  return url.toString();
}

// Read a response body up to maxBytes, aborting if the body exceeds it.
// Streams when a body reader exists; otherwise reads fully and checks after.
export async function readBounded(response: Response, maxBytes: number): Promise<ArrayBuffer> {
  const body = (response as { body?: ReadableStream<Uint8Array> | null }).body;
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        received += value.byteLength;
        if (received > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new Error('response exceeds size limit');
        }
        chunks.push(value);
      }
    }
    const out = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out.buffer;
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > maxBytes) {
    throw new Error('response exceeds size limit');
  }
  return buffer;
}

export function decodeText(buffer: ArrayBuffer): string {
  return new TextDecoder().decode(new Uint8Array(buffer));
}
