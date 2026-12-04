import * as Phaser from 'phaser';
import { FONT } from '../config';
import { makeBackdrop, type Backdrop } from '../gfx/backdrop';
import { getLayout } from '../layout';
import {
  ARMORY,
  WEAPON_RARITY_INFO,
  armory,
  permDamage,
  permFireRate,
  upgradeCost,
  type ArmoryEntry,
  type WeaponKey,
} from '../logic/economy';
import { canUpgrade, loadSave, unlockText, upgradeWeapon, writeSave, type SaveData } from '../logic/save';
import { makeButton } from '../ui/button';
import { currencyBar, floatText, roundedPanel, screenHeader } from '../ui/widgets';

const PANEL_W = 490;
const PANEL_H = 440;
const GAP = 32;
const TAP_SLOP = 14;

interface HangarData {
  /** Weapon that was just upgraded (to celebrate it). */
  upgraded?: WeaponKey;
  unlocked?: WeaponKey[];
}

const pct = (x: number) => `+${Math.round((x - 1) * 100)}%`;

/** Permanent weapon upgrades: spend weapon cards + coins. */
export class HangarScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  private list!: Phaser.GameObjects.Container;
  private listTop = 0;
  private minScroll = 0;
  private scroll = 0;
  private velocity = 0;
  private dragging = false;
  private lastY = 0;
  private dragStartY = 0;
  /** How far the current touch has dragged; taps that scrolled don't press buttons. */
  private moved = 0;

  constructor() {
    super('hangar');
  }

  create(data: HangarData): void {
    const L = getLayout();
    const W = L.width;
    const H = L.height;
    const save = loadSave();
    this.backdrop = makeBackdrop(this, W, H);
    this.scroll = 0;
    this.velocity = 0;
    this.dragging = false;
    this.moved = 0;
    const top = screenHeader(this, 'HANGAR', () => this.scene.start('menu'));
    currencyBar(this, save);
    // Opaque header so panels scroll underneath it.
    const headerBottom = top + 40;
    this.add.rectangle(0, 0, W, headerBottom, 0x05060f, 0.96).setOrigin(0).setDepth(40);
    this.add
      .text(W / 2, top + 4, 'Cards + coins upgrade a weapon for good. Scroll for more.', {
        fontFamily: FONT,
        fontSize: '28px',
        color: '#8a93c9',
      })
      .setOrigin(0.5)
      .setDepth(60);

    this.listTop = headerBottom + 16;
    this.list = this.add.container(0, this.listTop);
    let focusY = 0;
    ARMORY.forEach((entry, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = W / 2 + (col === 0 ? -1 : 1) * (PANEL_W / 2 + 20) - PANEL_W / 2;
      const y = row * (PANEL_H + GAP);
      if (data?.upgraded === entry.key) focusY = y;
      // Build the panel, then move everything it created into the scrolling list.
      const before = new Set(this.children.list);
      this.panel(save, entry, x, y, data?.upgraded === entry.key);
      for (const obj of this.children.list.slice()) if (!before.has(obj)) this.list.add(obj);
    });
    const rows = Math.ceil(ARMORY.length / 2);
    const contentH = rows * (PANEL_H + GAP);
    const viewH = H - L.safeBottom - 10 - this.listTop;
    this.minScroll = Math.min(0, viewH - contentH);
    // Keep the weapon you just upgraded in view.
    this.setScroll(-Math.max(0, focusY - 40));

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.moved = 0;
      if (p.y < headerBottom) return;
      this.dragging = true;
      this.dragStartY = p.y;
      this.lastY = p.y;
      this.velocity = 0;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.dragging) return;
      const dy = p.y - this.lastY;
      this.lastY = p.y;
      this.moved = Math.max(this.moved, Math.abs(p.y - this.dragStartY));
      if (this.moved < TAP_SLOP) return;
      this.setScroll(this.scroll + dy);
      this.velocity = dy * 60;
    });
    const release = () => {
      this.dragging = false;
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);

    if (data?.upgraded) {
      const name = armory(data.upgraded).name;
      floatText(this, W / 2, H * 0.5, `${name}\nLV ${save.weapons[data.upgraded].level}!`, '#7ff3ff', 64);
      for (const k of data.unlocked ?? []) {
        this.time.delayedCall(900, () => floatText(this, W / 2, H * 0.6, `NEW WEAPON\n${armory(k).name}`, '#ffd75a', 64));
      }
    }
  }

  private panel(save: SaveData, entry: ArmoryEntry, x: number, y: number, celebrate: boolean): void {
    const w = save.weapons[entry.key];
    const locked = w.level === 0;
    const rarity = WEAPON_RARITY_INFO[entry.rarity];
    const color = locked ? 0x2d3566 : rarity.color;
    roundedPanel(this, x, y, PANEL_W, PANEL_H, color, { line: locked ? 3 : 4 });

    const icon = this.add.image(x + 76, y + 82, `icon-${entry.key}`).setScale(0.85);
    if (locked) icon.setAlpha(0.25);
    this.add
      .text(x + 148, y + 58, entry.name, {
        fontFamily: FONT,
        fontSize: '34px',
        fontStyle: 'bold',
        color: locked ? '#4a5078' : '#ffffff',
        wordWrap: { width: PANEL_W - 170 },
      })
      .setOrigin(0, 0.5);
    this.add
      .text(x + 148, y + 104, locked ? 'LOCKED' : `${rarity.label}  ·  LV ${w.level}`, {
        fontFamily: FONT,
        fontSize: '26px',
        fontStyle: 'bold',
        color: locked ? '#4a5078' : rarity.css,
      })
      .setOrigin(0, 0.5);

    if (locked) {
      this.add.image(x + PANEL_W / 2, y + 250, 'lock').setScale(0.9);
      const req = entry.unlock!;
      const have = save.weapons[req.weapon].level;
      this.add
        .text(x + PANEL_W / 2, y + 355, `Unlocks at ${unlockText(entry.key)}\n(now LV ${have})`, {
          fontFamily: FONT,
          fontSize: '28px',
          color: '#8a93c9',
          align: 'center',
          lineSpacing: 8,
        })
        .setOrigin(0.5);
      return;
    }

    // What the current level gives, and what the next one would.
    const statText = (level: number) =>
      entry.key === 'blaster'
        ? `${pct(permDamage(level))} dmg · ${pct(permFireRate(level))} rate`
        : `${pct(permDamage(level))} damage`;
    this.add
      .text(x + 28, y + 170, w.level > 1 ? statText(w.level) : 'No bonus yet', {
        fontFamily: FONT,
        fontSize: '28px',
        color: '#c6cff5',
      })
      .setOrigin(0, 0.5);

    const cost = upgradeCost(w.level);
    if (!cost) {
      this.add
        .text(x + PANEL_W / 2, y + 320, 'MAX LEVEL', { fontFamily: FONT, fontSize: '46px', fontStyle: 'bold', color: '#ffd75a' })
        .setOrigin(0.5);
      return;
    }
    this.add
      .text(x + 28, y + 210, `Next: ${statText(w.level + 1)}`, { fontFamily: FONT, fontSize: '26px', color: '#7fe6ff' })
      .setOrigin(0, 0.5);

    // Cards progress bar.
    const barX = x + 80;
    const barW = PANEL_W - 108;
    const barY = y + 262;
    const frac = Math.min(1, w.cards / cost.cards);
    const enoughCards = w.cards >= cost.cards;
    this.add.image(x + 46, barY, 'card').setScale(0.6).setTint(color);
    this.add.rectangle(barX, barY, barW, 36, 0x1b1f3a).setOrigin(0, 0.5).setStrokeStyle(3, 0x4a3f8a);
    if (frac > 0) this.add.rectangle(barX, barY, barW * frac, 36, enoughCards ? 0x3ddc84 : 0x8f6bff).setOrigin(0, 0.5);
    this.add
      .text(barX + barW / 2, barY, `${w.cards} / ${cost.cards}`, {
        fontFamily: FONT,
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0b0f24',
        strokeThickness: 5,
      })
      .setOrigin(0.5);

    const btnY = y + 362;
    const btnW = PANEL_W - 56;
    if (canUpgrade(save, entry.key)) {
      makeButton(
        this,
        x + PANEL_W / 2,
        btnY,
        `UPGRADE  ${cost.coins.toLocaleString('en-US')}`,
        () => {
          if (this.moved >= TAP_SLOP) return; // that was a scroll, not a tap
          const fresh = loadSave();
          const unlocked = upgradeWeapon(fresh, entry.key);
          if (!unlocked) return;
          writeSave(fresh);
          this.cameras.main.flash(160, 120, 230, 255);
          this.scene.restart({ upgraded: entry.key, unlocked } satisfies HangarData);
        },
        { width: btnW, height: 92, fontSize: 32, color: 0x3ddc84, icon: 'coin', iconScale: 0.6 },
      );
    } else {
      // Say what's missing instead of showing a silent grey button.
      const label = enoughCards
        ? `Need ${(cost.coins - save.coins).toLocaleString('en-US')} more`
        : `Need ${cost.cards - w.cards} more cards`;
      makeButton(this, x + PANEL_W / 2, btnY, label, () => {}, {
        width: btnW,
        height: 92,
        fontSize: 28,
        disabled: true,
        icon: enoughCards ? 'coin' : 'card',
        iconScale: 0.5,
      });
    }
    if (celebrate) {
      const glow = this.add.image(x + 76, y + 82, 'glow').setTint(color).setScale(2.5).setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: glow, alpha: 0, scale: 4, duration: 900, onComplete: () => glow.destroy() });
    }
  }

  private setScroll(v: number): void {
    this.scroll = Phaser.Math.Clamp(v, this.minScroll, 0);
    this.list.y = this.listTop + this.scroll;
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
