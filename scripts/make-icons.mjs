// Renders the home-screen icons as PNGs with no dependencies (pure JS + zlib).
// Run with: npm run icons
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const outDir = new URL('../public/icons/', import.meta.url);
mkdirSync(outDir, { recursive: true });

// ---- PNG encoding ---------------------------------------------------------
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(size, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB, no alpha (iOS prefers opaque icons)
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- Scene ----------------------------------------------------------------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map((v) => v / 255);

const ORBS = [];
for (let k = 0; k < 7; k++) {
  const t = k / 6;
  ORBS.push({
    x: 0.17 + t * 0.62,
    y: 0.3 + 0.1 * Math.sin(t * Math.PI * 2.2 + 0.4),
    r: k === 6 ? 0.1 : 0.062 + k * 0.003,
    c: k === 6 ? hex(0xff5fd0) : mix(hex(0x5a8cff), hex(0xff4fd8), t),
    head: k === 6,
  });
}
const STARS = [
  [0.12, 0.12], [0.84, 0.1], [0.9, 0.55], [0.08, 0.62], [0.7, 0.86], [0.24, 0.9], [0.55, 0.12],
];
const SHIP = [
  [0.5, 0.6], [0.56, 0.72], [0.68, 0.86], [0.56, 0.83], [0.5, 0.88], [0.44, 0.83], [0.32, 0.86], [0.44, 0.72],
];

function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function shade(u, v) {
  // background nebula
  const d = Math.hypot(u - 0.45, v - 0.35);
  let col = mix([0.16, 0.06, 0.3], [0.01, 0.015, 0.05], clamp(d / 0.8));
  for (const [sx, sy] of STARS) {
    const s = Math.hypot(u - sx, v - sy);
    col = col.map((c) => c + 0.9 * Math.exp(-((s / 0.008) ** 2)));
  }
  // bullet streak
  if (Math.abs(u - 0.5) < 0.012 && v > 0.45 && v < 0.57) col = mix(col, [0.7, 0.95, 1], 0.9);
  // serpent (tail first so the head draws on top)
  for (const o of ORBS) {
    const dist = Math.hypot(u - o.x, v - o.y) / o.r;
    if (dist < 1) {
      const nz = Math.sqrt(1 - dist * dist);
      const nx = (u - o.x) / o.r;
      const ny = (v - o.y) / o.r;
      const light = clamp(0.35 + 0.65 * (-0.45 * nx - 0.55 * ny + 0.7 * nz));
      col = o.c.map((c) => clamp(c * (0.35 + 0.9 * light) + 0.25 * light ** 6));
      if (o.head) {
        for (const s of [-1, 1]) {
          const e = Math.hypot((u - (o.x + 0.045)) / 0.022, (v - (o.y + s * 0.035)) / 0.014);
          if (e < 1) col = [1, 0.97, 0.55];
        }
      }
    } else {
      const glow = Math.exp(-((dist - 1) * 3.2)) * 0.45;
      col = col.map((c, i) => c + o.c[i] * glow);
    }
  }
  // ship
  if (inPoly(u, v, SHIP)) {
    col = mix([0.92, 0.99, 1], [0.15, 0.35, 0.75], clamp((v - 0.6) / 0.28));
  } else {
    let near = Infinity;
    for (const [px, py] of SHIP) near = Math.min(near, Math.hypot(u - px, v - py));
    col = col.map((c, i) => c + [0.2, 0.75, 1][i] * 0.25 * Math.exp(-near / 0.03));
  }
  return col.map((c) => clamp(c));
}

function render(size, contentScale) {
  const SS = 3;
  const rgb = Buffer.alloc(size * size * 3);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = ((px + (sx + 0.5) / SS) / size - 0.5) / contentScale + 0.5;
          const v = ((py + (sy + 0.5) / SS) / size - 0.5) / contentScale + 0.5;
          acc = acc.map((a, i) => a + shade(u, v)[i]);
        }
      }
      const o = (py * size + px) * 3;
      for (let i = 0; i < 3; i++) rgb[o + i] = Math.round(clamp(acc[i] / (SS * SS)) * 255);
    }
  }
  return encodePng(size, rgb);
}

const targets = [
  ['icon-180.png', 180, 1],
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  // Android/Chrome may crop maskable icons to a circle; keep content in the middle 80%.
  ['icon-maskable-512.png', 512, 0.8],
];
for (const [name, size, scale] of targets) {
  writeFileSync(new URL(name, outDir), render(size, scale));
  console.log(`wrote public/icons/${name}`);
}
