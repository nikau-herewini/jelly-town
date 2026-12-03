import type { Art, Family, Palette, Role } from './types.ts';

const base83 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';
export const PALETTE_RULE = 'print-ink-2';
// DC is a packed 24-bit sRGB integer. Validate the entire encoding before using it.
export function decodeDc(hash: string): number | null {
  if (hash.length < 6 || hash.length > 166) return null;
  const values = [...hash].map((c) => base83.indexOf(c));
  if (values.some((n) => n < 0) || values[0] > 80) return null;
  const nx = (values[0] % 9) + 1,
    ny = Math.floor(values[0] / 9) + 1;
  if (hash.length !== 4 + nx * ny * 2) return null;
  const dc = values.slice(2, 6).reduce((v, n) => v * 83 + n, 0);
  if (dc > 0xffffff) return null;
  for (let i = 6; i < values.length; i += 2) if (values[i] * 83 + values[i + 1] >= 19 ** 3) return null;
  return dc;
}

// Curated family pigments stay recognisable under a restrained print-colour tint.
const pigments: Record<Family, [number, number, number, number]> = {
  'art-deco': [0xe8c997, 0x81ae9e, 0x306968, 0xd69b50],
  futuristic: [0xc6d7cb, 0x85aba6, 0x4b797e, 0xe99f67],
  gothic: [0x9d8e95, 0xb8a3a0, 0x574d69, 0xc69873],
  'storybook-cottage': [0xedce9d, 0xddba94, 0xac624e, 0x729475],
  industrial: [0xbf7e66, 0xd3a088, 0x4f6267, 0xd7a663],
};
const inks = { amber: 0xcd754b, lagoon: 0x559b9a, night: 0x625b80, paper: 0xe7c978, moss: 0x80a16d };
const toHex = (n: number) => '#' + n.toString(16).padStart(6, '0');
function mix(a: number, b: number, p: number) {
  let result = 0;
  for (const shift of [16, 8, 0])
    result |= Math.floor((((a >>> shift) & 255) * (100 - p) + ((b >>> shift) & 255) * p + 50) / 100) << shift;
  return result;
}
function ink(dc: number): keyof typeof inks {
  const r = dc >>> 16,
    g = (dc >>> 8) & 255,
    b = dc & 255,
    l = (54 * r + 183 * g + 19 * b) >>> 8;
  if (l < 96) return 'night';
  if (l > 184) return 'paper';
  if (r > b + 15 && r >= g) return 'amber';
  if (g > r + 9 && g > b + 9) return 'moss';
  return 'lagoon';
}
export function palette(family: Family, art: Art | undefined, reasons: string[]): Palette {
  let dc: number | null = null;
  if (!art) reasons.push('poster-missing');
  else if (!art.hash) reasons.push('hash-missing');
  else if (art.hashTag !== art.tag) reasons.push('hash-stale');
  else {
    dc = decodeDc(art.hash);
    if (dc === null) reasons.push('hash-invalid');
  }
  const [wall, second, roof, accent] = pigments[family];
  const swatch = dc === null ? null : ink(dc),
    tint = swatch ? inks[swatch] : accent;
  const colors: Record<Role, string> = {
    wall: toHex(mix(wall, tint, swatch ? 18 : 0)),
    secondary: toHex(mix(second, tint, swatch ? 26 : 0)),
    roof: toHex(mix(roof, tint, swatch ? 22 : 0)),
    trim: '#f7e2b7',
    accent: toHex(mix(accent, tint, swatch ? 72 : 0)),
    glass: '#416575',
    wood: '#865b48',
    metal: '#546469',
    door: '#354e51',
    light: '#ffdf8c',
    stone: '#b5a996',
    ink: '#293d43',
  };
  return { source: swatch ? 'tagged-dc' : 'family', swatch: swatch ?? 'house', dc, colors };
}
