import * as Phaser from 'phaser';
import { FONT } from '../config';
import { makeBackdrop, type Backdrop } from '../gfx/backdrop';
import { getLayout } from '../layout';
import { DIFFICULTIES } from '../logic/difficulty';
import { levelConfig, SECTOR_COUNT } from '../logic/levels';
import { loadSave, totalStars } from '../logic/save';
import { getSettings } from '../logic/settings';
import { SHAPE_NAMES } from '../logic/shapes';
import { TWIST_INFO } from '../logic/twists';
import { currencyBar, roundedPanel, screenHeader, starRow } from '../ui/widgets';

const ROW_H = 150;
const ROW_GAP = 18;
/** How many locked sectors to preview beyond the newest one. */
const PREVIEW = 2;
const TAP_SLOP = 14;

/** Scrollable list of sectors, newest first. Tap one to (re)play it. */
export class SectorsScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  private list!: Phaser.GameObjects.Container;
  private listTop = 0;
  private minScroll = 0;
  private scroll = 0;
  private velocity = 0;
  private dragging = false;
  private dragStartY = 0;
  private lastY = 0;
  private moved = 0;
  private sectors: number[] = [];
  private unlocked = 1;

  constructor() {
    super('sectors');
  }

  create(): void {
    const L = getLayout();
    const W = L.width;
    const H = L.height;
    const save = loadSave();
    this.backdrop = makeBackdrop(this, W, H);
    this.unlocked = save.unlockedSector;
    this.scroll = 0;
    this.velocity = 0;
    this.dragging = false;

    // Opaque header so rows scroll underneath it.
    const headerBottom = L.hudY + 230;
    this.add.rectangle(0, 0, W, headerBottom, 0x05060f, 0.96).setOrigin(0).setDepth(40);
    screenHeader(this, 'SECTORS', () => this.scene.start('menu'));
    currencyBar(this, save);
    this.add
      .text(W / 2, L.hudY + 180, `★ ${totalStars(save)} / ${SECTOR_COUNT * 3} stars  ·  ${DIFFICULTIES[getSettings().difficulty].label}`, { fontFamily: FONT, fontSize: '30px', color: '#ffd75a' })
      .setOrigin(0.5)
      .setDepth(60);

    this.listTop = headerBottom + 20;
    this.list = this.add.container(0, this.listTop);
    this.sectors = [];
    for (let s = Math.min(this.unlocked + PREVIEW, SECTOR_COUNT); s >= 1; s--) this.sectors.push(s);
    this.sectors.forEach((s, i) => this.addRow(s, i * (ROW_H + ROW_GAP), save.stars[s] ?? 0));
    const contentH = this.sectors.length * (ROW_H + ROW_GAP);
    const viewH = H - L.safeBottom - 20 - this.listTop;
    this.minScroll = Math.min(0, viewH - contentH);
    // Start with the newest playable sector near the top.
    const above = this.sectors.indexOf(this.unlocked);
    this.scroll = Math.max(this.minScroll, -(above * (ROW_H + ROW_GAP)) + 40);
    this.list.y = this.listTop + this.scroll;

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.y < headerBottom) return;
      this.dragging = true;
      this.dragStartY = p.y;
      this.lastY = p.y;
      this.moved = 0;
      this.velocity = 0;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.dragging) return;
      const dy = p.y - this.lastY;
      this.lastY = p.y;
      this.moved = Math.max(this.moved, Math.abs(p.y - this.dragStartY));
      this.setScroll(this.scroll + dy);
      this.velocity = dy * 60;
    });
    const release = (p: Phaser.Input.Pointer) => {
      if (!this.dragging) return;
      this.dragging = false;
      if (this.moved < TAP_SLOP) {
        this.velocity = 0;
        this.tapAt(p.y);
      }
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
  }

  private setScroll(v: number): void {
    this.scroll = Phaser.Math.Clamp(v, this.minScroll, 0);
    this.list.y = this.listTop + this.scroll;
  }

  private tapAt(y: number): void {
    const local = y - this.list.y;
    const i = Math.floor(local / (ROW_H + ROW_GAP));
    if (i < 0 || i >= this.sectors.length || local - i * (ROW_H + ROW_GAP) > ROW_H) return;
    const sector = this.sectors[i];
    if (sector > this.unlocked) return;
    this.scene.start('game', { sector });
  }

  private addRow(sector: number, y: number, stars: number): void {
    const W = getLayout().width;
    const level = levelConfig(sector);
    const locked = sector > this.unlocked;
    const current = sector === this.unlocked;
    const boss = level.serpent.boss;
    const color = locked ? 0x2d3566 : boss ? 0xff3355 : current ? 0xffc93c : 0x4a3f8a;
    const x = 40;
    const w = W - 80;
    const parts: Phaser.GameObjects.GameObject[] = [
      roundedPanel(this, x, y, w, ROW_H, color, { fill: current ? 0x1a1640 : 0x0b0f24, line: current || boss ? 5 : 3 }),
    ];

    // Sector number badge.
    parts.push(this.add.circle(x + 90, y + ROW_H / 2, 54, locked ? 0x1a1f3a : boss ? 0x5a1024 : 0x231c52).setStrokeStyle(4, color));
    parts.push(
      this.add
        .text(x + 90, y + ROW_H / 2, String(sector), {
          fontFamily: FONT,
          fontSize: sector >= 100 ? '38px' : '50px',
          fontStyle: 'bold',
          color: locked ? '#4a5078' : '#ffffff',
        })
        .setOrigin(0.5),
    );

    const name = locked ? 'Unknown signal' : level.serpent.name;
    parts.push(
      this.add
        .text(x + 175, y + 50, (boss && !locked ? (sector === SECTOR_COUNT ? 'FINAL · ' : 'BOSS · ') : '') + name, {
          fontFamily: FONT,
          fontSize: '40px',
          fontStyle: 'bold',
          color: locked ? '#4a5078' : boss ? '#ff7a8f' : '#ffffff',
        })
        .setOrigin(0, 0.5),
    );
    parts.push(
      this.add
        .text(x + 175, y + 102, locked ? 'Clear the previous sector' : [`${SHAPE_NAMES[level.shape]} route`, ...level.twists.map((t) => TWIST_INFO[t].name.toLowerCase())].join(' · '), {
          fontFamily: FONT,
          fontSize: '28px',
          color: locked ? '#3a4064' : '#8a93c9',
        })
        .setOrigin(0, 0.5),
    );

    if (locked) {
      parts.push(this.add.image(x + w - 80, y + ROW_H / 2, 'lock').setScale(0.6));
    } else if (current && stars === 0) {
      parts.push(
        this.add
          .text(x + w - 40, y + ROW_H / 2, 'PLAY ▶', { fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: '#ffd75a' })
          .setOrigin(1, 0.5),
      );
    } else {
      parts.push(starRow(this, x + w - 120, y + ROW_H / 2, stars, 0.42, 52));
    }
    this.list.add(parts);
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs, 50) / 1000;
    this.backdrop.update(dt);
    if (!this.dragging && Math.abs(this.velocity) > 5) {
      this.setScroll(this.scroll + this.velocity * dt);
      this.velocity *= Math.pow(0.04, dt); // fling with friction
    }
  }
}
