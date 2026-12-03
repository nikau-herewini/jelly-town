// Full IDs are opaque. Only human-authored metadata gets NFC normalisation.
const utf8 = new TextEncoder();
export function fields(parts: readonly (string | undefined)[]): Uint8Array {
  const bytes: number[] = [];
  for (const value of parts) {
    if (value === undefined) {
      bytes.push(0);
      continue;
    }
    const b = utf8.encode(value),
      n = b.length;
    bytes.push(1, n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
    for (const x of b) bytes.push(x);
  }
  return Uint8Array.from(bytes);
}
export function fnv1a(bytes: Uint8Array): number {
  let h = 2166136261;
  for (const b of bytes) h = Math.imul(h ^ b, 16777619) >>> 0;
  return h;
}
export function sampler(family: string, version: string, server: string, item: string) {
  return (label: string, count: number) => {
    if (!Number.isSafeInteger(count) || count < 1 || count > 0x1_0000_0000)
      throw Error('Invalid choice interval');
    // Published mapping for equal-weight catalogue intervals; no stateful draw counter.
    return fnv1a(fields(['building', version, family, server, item, label])) % count;
  };
}
