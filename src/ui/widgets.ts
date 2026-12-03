import * as Phaser from 'phaser';
import { FONT } from '../config';
import { getLayout } from '../layout';
import { armory, type Reward, type WeaponKey } from '../logic/economy';
import type { SaveData } from '../logic/save';
import { makeButton } from './button';

export const GOLD = 0xffc93c;
export const GREY_STAR = 0x3a4064;

/** Compact number: 950, 1.2k, 34k. */
export function short(n: number): string {
  if (n >= 100_000) return `${Math.round(n / 1000)}k`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return n.toLocaleString('en-US');
}

/** Coins and diamonds, top-right. */
export function currencyBar(scene: Phaser.Scene, save: SaveData, depth = 50): void {
  const L = getLayout();
  const y = L.hudY;
  const pill = (right: number, icon: string, value: number, color: string) => {
    const text = scene.add
      .text(right - 26, y, short(value), { fontFamily: FONT, fontSize: '38px', fontStyle: 'bold', color })
      .setOrigin(1, 0.5)
      .setDepth(depth + 1);
    const w = text.width + 100;
    const g = scene.add.graphics().setDepth(depth);
    g.fillStyle(0x0b0f24, 0.85);
    g.fillRoundedRect(right - w, y - 34, w, 68, 34);
    g.lineStyle(3, 0x2d3566, 1);
    g.strokeRoundedRect(right - w, y - 34, w, 68, 34);
    scene.add.image(right - w + 38, y, icon).setScale(0.7).setDepth(depth + 1);
    return right - w - 16;
  };
  const next = pill(L.width - 30, 'gem', save.diamonds, '#bff3ff');
  pill(next, 'coin', save.coins, '#ffe08a');
}

/** Back button (top-left) and a screen title under it. Returns the y below the header. */
export function screenHeader(scene: Phaser.Scene, title: string, onBack: () => void): number {
  const L = getLayout();
  makeButton(scene, 110, L.hudY, '‹ BACK', onBack, { width: 170, height: 76, fontSize: 32, color: 0x8a93c9, depth: 60 });
  scene.add
    .text(L.width / 2, L.hudY + 110, title, { fontFamily: FONT, fontSize: '64px', fontStyle: 'bold', color: '#e9fbff' })
    .setOrigin(0.5)
    .setShadow(0, 0, '#4fd8ff', 20, false, true)
    .setDepth(60);
  return L.hudY + 180;
}

/** Row of 3 stars, `count` of them gold. */
export function starRow(scene: Phaser.Scene, x: number, y: number, count: number, scale = 0.4, gap = 44): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  for (let i = 0; i < 3; i++) {
    c.add(
      scene.add
        .image((i - 1) * gap, i === 1 ? -scale * 10 : 0, 'star')
        .setScale(scale)
        .setTint(i < count ? GOLD : GREY_STAR),
    );
  }
  return c;
}

export function roundedPanel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  color: number,
  opts: { fill?: number; fillAlpha?: number; line?: number; radius?: number } = {},
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.fillStyle(opts.fill ?? 0x0b0f24, opts.fillAlpha ?? 0.92);
  g.fillRoundedRect(x, y, w, h, opts.radius ?? 24);
  g.lineStyle(opts.line ?? 3, color, 1);
  g.strokeRoundedRect(x, y, w, h, opts.radius ?? 24);
  return g;
}

/** Floating message that drifts up and fades. */
export function floatText(scene: Phaser.Scene, x: number, y: number, text: string, color: string, size = 48, depth = 900): void {
  const t = scene.add
    .text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color, align: 'center' })
    .setOrigin(0.5)
    .setDepth(depth)
    .setShadow(0, 0, '#000000', 14, false, true);
  scene.tweens.add({ targets: t, y: y - 80, alpha: 0, delay: 1100, duration: 700, onComplete: () => t.destroy() });
}

// ---------------------------------------------------------------------------
// Reward tiles

const TILE_W = 300;
const TILE_H = 170;
const TILE_GAP = 24;

interface Tile {
  icon: string;
  iconScale: number;
  amount: string;
  label: string;
  color: number;
}

function tilesFor(r: Reward): Tile[] {
  const tiles: Tile[] = [];
  if (r.coins > 0) tiles.push({ icon: 'coin', iconScale: 1, amount: `+${short(r.coins)}`, label: 'coins', color: GOLD });
  if (r.diamonds > 0) tiles.push({ icon: 'gem', iconScale: 1, amount: `+${r.diamonds}`, label: 'diamonds', color: 0x6fd9ff });
  for (const [key, n] of Object.entries(r.cards) as [WeaponKey, number][]) {
    if (n > 0) tiles.push({ icon: `icon-${key}`, iconScale: 0.55, amount: `+${n}`, label: `${armory(key).name} cards`, color: 0xc85cff });
  }
  return tiles;
}

/** Height a reward grid will take (so callers can lay out around it). */
export function rewardGridHeight(r: Reward): number {
  const rows = Math.max(1, Math.ceil(tilesFor(r).length / 3));
  return rows * TILE_H + (rows - 1) * TILE_GAP;
}

/** Grid of reward tiles centred on x, starting at top y. Pops in one by one. */
export function rewardGrid(scene: Phaser.Scene, x: number, top: number, r: Reward, depth: number, startDelay = 0): void {
  const tiles = tilesFor(r);
  if (!tiles.length) {
    scene.add
      .text(x, top + 40, 'No rewards this time', { fontFamily: FONT, fontSize: '34px', color: '#6b7299' })
      .setOrigin(0.5)
      .setDepth(depth);
    return;
  }
  tiles.forEach((t, i) => {
    const row = Math.floor(i / 3);
    const inRow = Math.min(3, tiles.length - row * 3);
    const col = i % 3;
    const cx = x + (col - (inRow - 1) / 2) * (TILE_W + TILE_GAP);
    const cy = top + row * (TILE_H + TILE_GAP) + TILE_H / 2;
    const parts: Phaser.GameObjects.GameObject[] = [
      roundedPanel(scene, -TILE_W / 2, -TILE_H / 2, TILE_W, TILE_H, t.color, { fill: 0x10153a, line: 3, radius: 20 }),
      scene.add.image(-TILE_W / 2 + 62, -12, t.icon).setScale(t.iconScale),
      scene.add
        .text(-TILE_W / 2 + 120, -14, t.amount, { fontFamily: FONT, fontSize: '50px', fontStyle: 'bold', color: '#ffffff' })
        .setOrigin(0, 0.5),
      scene.add
        .text(0, TILE_H / 2 - 30, t.label, {
          fontFamily: FONT,
          fontSize: '24px',
          color: '#aab4e8',
          align: 'center',
          fixedWidth: TILE_W - 16,
        })
        .setOrigin(0.5),
    ];
    const tile = scene.add.container(cx, cy, parts).setDepth(depth).setScale(0.4).setAlpha(0);
    scene.tweens.add({ targets: tile, scale: 1, alpha: 1, delay: startDelay + i * 130, duration: 280, ease: 'Back.Out' });
  });
}
