// Original fixture illustrations for the Workshop. No downloaded art or font.
// Rebuild only on explicit --write; the default verifies PNGs, tags and actual DCs.
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../apps/workshop/fixtures', import.meta.url));
const families = ['art-deco', 'futuristic', 'gothic', 'storybook-cottage', 'industrial'];
const sizes = [
  [128, 192],
  [144, 192],
  [144, 144],
  [192, 108],
];
const printRuns = [
  ['#c66f62', '#f0c187', '#df9e7e', '#aa756a', '#374556', '#ffe5a1'],
  ['#53829a', '#b1d5c8', '#7cabad', '#628f99', '#344c65', '#f9db9a'],
  ['#252b48', '#515c78', '#495272', '#35425a', '#262d45', '#e7ca9a'],
  ['#f3dfa9', '#fff2d4', '#e0cfa7', '#e4d6b7', '#677a78', '#f7ab64'],
];
const bytes = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) {
    c ^= b;
    for (let n = 0; n < 8; n++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]),
    b = Buffer.alloc(12 + data.length);
  b.writeUInt32BE(data.length);
  body.copy(b, 4);
  b.writeUInt32BE(crc(body), b.length - 4);
  return b;
}
function png(w, h, pixels) {
  const dims = Buffer.alloc(13);
  dims.writeUInt32BE(w);
  dims.writeUInt32BE(h, 4);
  dims[8] = 8;
  dims[9] = 2;
  const scan = Buffer.alloc((3 * w + 1) * h);
  for (let y = 0; y < h; y++) pixels.copy(scan, (3 * w + 1) * y + 1, 3 * w * y, 3 * w * (y + 1));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', dims),
    chunk('IDAT', deflateSync(scan, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';
function hash(pixels) {
  const sum = [0, 0, 0];
  for (let i = 0; i < pixels.length; i++) {
    const s = pixels[i] / 255;
    sum[i % 3] += s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }
  const dc = sum.reduce((v, n) => {
    const l = (3 * n) / pixels.length;
    return 256 * v + Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055));
  }, 0);
  return { dc, hash: '00' + [3, 2, 1, 0].map((i) => alphabet[Math.floor(dc / 83 ** i) % 83]).join('') };
}
function illustration(family, k) {
  const [w, h] = sizes[k],
    pigments = printRuns[k].map(bytes),
    [top, bottom, far, water, ink, sun] = pigments;
  const buf = Buffer.alloc(w * h * 3),
    unit = h / 120,
    edge = w / unit / 2;
  const fill = (test, color) => {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = (i + 0.5 - w / 2) / unit,
          y = (j + 0.5) / unit;
        if (test(x, y)) for (let c = 0; c < 3; c++) buf[(j * w + i) * 3 + c] = color[c];
      }
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      for (let c = 0; c < 3; c++)
        buf[(j * w + i) * 3 + c] = Math.round(top[c] + ((bottom[c] - top[c]) * j) / (h - 1));
  const rect = (l, t, r, b, color) => fill((x, y) => x >= l && x < r && y >= t && y < b, color);
  const ellipse = (cx, cy, rx, ry, color) =>
    fill((x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, color);
  const poly = (points, color) =>
    fill((x, y) => {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [a, b] = points[i],
          [c, d] = points[j];
        if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) inside = !inside;
      }
      return inside;
    }, color);
  const line = (a, b, c, d, r, color) => {
    const dx = c - a,
      dy = d - b;
    fill((x, y) => {
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy)));
      return (x - a - t * dx) ** 2 + (y - b - t * dy) ** 2 < r * r;
    }, color);
  };
  // The horizon is shared print language, not an item-dependent server asset.
  ellipse(family === 'futuristic' ? -10 : 10, 39, 16, 16, sun);
  poly(
    [
      [-edge, 77],
      [-edge, 68],
      [-25, 56],
      [-7, 66],
      [12, 52],
      [33, 67],
      [edge, 55],
      [edge, 90],
      [-edge, 90],
    ],
    far,
  );
  poly(
    [
      [-edge, 78],
      [-26, 80],
      [2, 69],
      [24, 76],
      [edge, 68],
      [edge, 120],
      [-edge, 120],
    ],
    water,
  );
  if (family === 'art-deco') {
    // An express crosses a viaduct. Pale cut-outs separate the piers.
    rect(-edge, 69, edge, 94, ink);
    for (let x = -96; x < edge + 24; x += 18) {
      ellipse(x, 86, 6.4, 9, water);
      rect(x - 6.4, 86, x + 6.4, 97, water);
    }
    poly(
      [
        [-30, 67],
        [-30, 59],
        [10, 59],
        [19, 62],
        [25, 67],
      ],
      ink,
    );
    rect(-27, 61, 9, 63, sun);
    for (let x = -23; x < 9; x += 7) rect(x, 61, x + 1.3, 63, ink);
    line(-edge, 69, edge, 69, 0.8, sun);
  } else if (family === 'futuristic') {
    // Orbit and launch trail, with a lit face on the original rocket.
    fill((x, y) => {
      const xx = x + 10,
        yy = y - 39;
      return Math.abs((xx / 25) ** 2 + ((yy + xx * 0.27) / 6) ** 2 - 1) < 0.16;
    }, far);
    poly(
      [
        [-12, 89],
        [1, 71],
        [8, 66],
        [-1, 91],
        [-23, 104],
      ],
      sun,
    );
    poly(
      [
        [1, 75],
        [4, 58],
        [19, 43],
        [20, 58],
        [12, 73],
      ],
      ink,
    );
    poly(
      [
        [11, 64],
        [19, 44],
        [18, 58],
        [13, 69],
      ],
      bottom,
    );
    poly(
      [
        [3, 62],
        [-5, 66],
        [-8, 77],
        [4, 70],
      ],
      ink,
    );
    poly(
      [
        [13, 67],
        [15, 75],
        [9, 82],
        [9, 71],
      ],
      ink,
    );
    ellipse(12, 58, 2.6, 2.6, sun);
  } else if (family === 'gothic') {
    for (const [x, y, s] of [
      [-25, 99, 1],
      [-15, 92, 0.65],
      [28, 101, 1.12],
      [17, 92, 0.57],
      [-44, 94, 0.9],
      [51, 99, 0.8],
    ]) {
      for (const [dy, dx] of [
        [0, 7],
        [10, 9],
        [19, 11],
      ])
        poly(
          [
            [x, y - (47 - dy) * s],
            [x - dx * s, y - (19 - dy) * s],
            [x + dx * s, y - (19 - dy) * s],
          ],
          ink,
        );
      rect(x - s, y - 12 * s, x + s, y, ink);
    }
    poly(
      [
        [-19, 39],
        [-11, 37],
        [-5, 41],
        [1, 36],
        [9, 34],
        [1, 41],
        [-4, 46],
        [-10, 41],
      ],
      ink,
    );
  } else if (family === 'storybook-cottage') {
    poly(
      [
        [-edge, 93],
        [-26, 80],
        [-8, 84],
        [12, 74],
        [33, 83],
        [edge, 76],
        [edge, 120],
        [-edge, 120],
      ],
      ink,
    );
    poly(
      [
        [-8, 80],
        [-5, 58],
        [3, 58],
        [6, 80],
      ],
      bottom,
    );
    poly(
      [
        [-7, 58],
        [-1, 49],
        [5, 58],
      ],
      ink,
    );
    for (const [a, b, c, d] of [
      [-1, 58, -12, 46],
      [-1, 58, 11, 47],
      [-1, 58, 10, 70],
      [-1, 58, -13, 69],
    ])
      line(a, b, c, d, 1.7, sun);
    for (let i = 0; i < 21; i++)
      ellipse(-edge + 3 + ((i * 19) % (2 * edge - 4)), 94 + ((i * 7) % 15), 1.2, 0.8, far);
  } else {
    rect(-edge, 90, edge, 97, ink);
    for (let i = 0; i < 6; i++) {
      const x = -30 + i * 11;
      rect(x, 82 - (i % 2) * 5, x + 10, 89, far);
      line(x + 1, 85, x + 8, 85, 0.5, sun);
    }
    rect(-15, 55, -12, 89, ink);
    poly(
      [
        [-18, 57],
        [21, 45],
        [22, 48],
        [-14, 61],
      ],
      ink,
    );
    line(-14, 58, -13, 45, 1, ink);
    line(-13, 45, 19, 46, 0.7, ink);
    line(18, 47, 18, 69, 0.5, ink);
    rect(13, 69, 22, 75, ink);
    line(-14, 67, -5, 88, 1, ink);
  }
  // Two registration rules give a visible, asymmetric crop check on the physical frame.
  rect(-edge + 3, 3, edge - 3, 3.7, bottom);
  rect(-edge + 3, 116, edge - 3, 116.8, sun);
  rect(-edge + 5, 109, -edge + 19, 110.5, sun);
  for (let n = 0; n < k + 1; n++) rect(edge - 6 - n * 3, 109, edge - 4.5 - n * 3, 111, sun);
  return { w, h, pixels: buf };
}
const writing = process.argv[2] === '--write';
if (process.argv.length > (writing ? 3 : 2)) throw Error('Use --write or no arguments');
const manifest = {};
if (writing) mkdirSync(join(root, 'art'), { recursive: true });
function emit(path, data) {
  if (writing) writeFileSync(path, data);
  else if (!readFileSync(path).equals(Buffer.from(data)))
    throw Error('Fixture bytes differ: ' + path.split('/').at(-1));
}
for (const family of families)
  for (let k = 0; k < 4; k++) {
    const id = family + '-' + (k + 1),
      { w, h, pixels } = illustration(family, k);
    const out = png(w, h, pixels),
      sha = createHash('sha256').update(out).digest('hex');
    emit(join(root, 'art', id + '.png'), out);
    manifest[id] = { width: w, height: h, ...hash(pixels), tag: sha.slice(0, 20), sha256: sha };
  }
emit(
  join(root, 'art-manifest.ts'),
  '// Generated by tools/p02/posters.mjs; source fixtures only.\nexport const posters: Record<string,{width:number;height:number;dc:number;hash:string;tag:string;sha256:string}> = ' +
    JSON.stringify(manifest, null, 2) +
    ';\n',
);
console.log(`${writing ? 'Wrote' : 'Verified'} 20 original PNG fixtures, pixel-derived DC hashes and tags.`);
