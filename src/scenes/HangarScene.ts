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
const GAP = 40;

interface HangarData {
  /** Weapon that was just upgraded (to celebrate it). */
  upgraded?: WeaponKey;
  unlocked?: WeaponKey[];
}

const pct = (x: number) => `+${Math.round((x - 1) * 100)}%`;

/** Permanent weapon upgrades: spend weapon cards + coins. */
export class HangarScene extends Phaser.Scene {
  private backdrop!: Backdrop;

  constructor() {
    super('hangar');
  }

  create(data: HangarData): void {
    const L = getLayout();
    const W = L.width;
    const H = L.height;
    const save = loadSave();
    this.backdrop = makeBackdrop(this, W, H);
    const top = screenHeader(this, 'HANGAR', () => this.scene.start('menu'));
    currencyBar(this, save);
    this.add
      .text(W / 2, top + 4, 'Cards + coins upgrade a weapon for good.', { fontFamily: FONT, fontSize: '28px', color: '#8a93c9' })
      .setOrigin(0.5);

    const gridTop = top + 50;
    const rowGap = Math.min(GAP, Math.max(16, (H - L.safeBottom - gridTop - 3 * PANEL_H) / 3));
    ARMORY.forEach((entry, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = W / 2 + (col === 0 ? -1 : 1) * (PANEL_W / 2 + 20) - PANEL_W / 2;
      const y = gridTop + row * (PANEL_H + rowGap);
      this.panel(save, entry, x, y, data?.upgraded === entry.key);
    });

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

  update(_time: number, deltaMs: number): void {
    this.backdrop.update(Math.min(deltaMs, 50) / 1000);
  }
}
