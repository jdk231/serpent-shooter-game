import * as Phaser from 'phaser';
import { FONT } from '../config';
import { makeBackdrop, type Backdrop } from '../gfx/backdrop';
import { getLayout } from '../layout';
import { CRATES, WEAPON_RARITY_INFO, openCrate, type CrateDef, type Reward } from '../logic/economy';
import { applyReward, loadSave, unlockedWeapons, writeSave, type SaveData } from '../logic/save';
import { makeButton } from '../ui/button';
import { currencyBar, rewardGrid, rewardGridHeight, roundedPanel, screenHeader } from '../ui/widgets';

const ROW_H = 360;

/** Spend diamonds on loot crates full of weapon cards and coins. */
export class CratesScene extends Phaser.Scene {
  private backdrop!: Backdrop;

  constructor() {
    super('crates');
  }

  create(): void {
    const L = getLayout();
    const W = L.width;
    const H = L.height;
    const save = loadSave();
    this.backdrop = makeBackdrop(this, W, H);
    const top = screenHeader(this, 'SUPPLY CRATES', () => this.scene.start('menu'));
    currencyBar(this, save);

    const gap = Math.min(40, Math.max(16, (H - L.safeBottom - 160 - top - 3 * ROW_H) / 3));
    CRATES.forEach((crate, i) => this.row(save, crate, top + 30 + i * (ROW_H + gap)));

    this.add
      .text(W / 2, H - L.safeBottom - 90, 'Earn diamonds by clearing new sectors\nand earning stars.', {
        fontFamily: FONT,
        fontSize: '28px',
        color: '#8a93c9',
        align: 'center',
        lineSpacing: 8,
      })
      .setOrigin(0.5);
  }

  private row(save: SaveData, crate: CrateDef, y: number): void {
    const W = getLayout().width;
    const x = 40;
    const w = W - 80;
    roundedPanel(this, x, y, w, ROW_H, crate.color, { line: 4 });
    const glow = this.add.image(x + 160, y + ROW_H / 2, 'glow').setTint(crate.color).setScale(3).setAlpha(0.35);
    glow.setBlendMode(Phaser.BlendModes.ADD);
    const art = this.add.image(x + 160, y + ROW_H / 2, 'crate').setTint(crate.color).setScale(1.05);
    this.tweens.add({ targets: art, y: art.y - 10, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    const tx = x + 310;
    this.add.text(tx, y + 56, crate.name, { fontFamily: FONT, fontSize: '44px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0, 0.5);
    const guarantee = WEAPON_RARITY_INFO[crate.guarantee];
    const lines = [
      `${crate.drops} card drops, ${crate.cardsPerDrop[0]}–${crate.cardsPerDrop[1]} cards each`,
      `${crate.coins[0]}–${crate.coins[1]} coins`,
      crate.guarantee === 'common' ? 'Cards for your unlocked weapons' : `At least one ${guarantee.label.toLowerCase()}+ weapon drop`,
    ];
    this.add
      .text(tx, y + 96, lines.join('\n'), { fontFamily: FONT, fontSize: '27px', color: '#aab4e8', lineSpacing: 10 })
      .setOrigin(0, 0);

    const afford = save.diamonds >= crate.cost;
    makeButton(this, tx + (w - 310 - 30) / 2, y + ROW_H - 70, `OPEN  ${crate.cost}`, () => this.open(crate), {
      width: w - 310 - 30,
      height: 96,
      fontSize: 36,
      color: crate.color,
      icon: 'gem',
      iconScale: 0.65,
      disabled: !afford,
    });
  }

  private open(crate: CrateDef): void {
    const save = loadSave();
    if (save.diamonds < crate.cost) return;
    save.diamonds -= crate.cost;
    const reward = openCrate(crate, unlockedWeapons(save));
    applyReward(save, reward);
    writeSave(save); // save first, so closing the app mid-animation loses nothing
    this.reveal(crate, reward);
  }

  private reveal(crate: CrateDef, reward: Reward): void {
    const L = getLayout();
    const W = L.width;
    const H = L.height;
    const D = 500;
    this.add.rectangle(0, 0, W, H, 0x02030a, 0.9).setOrigin(0).setDepth(D).setInteractive();
    const cy = H * 0.3;
    const halo = this.add.image(W / 2, cy, 'glow').setTint(crate.color).setScale(6).setAlpha(0.5).setDepth(D + 1);
    halo.setBlendMode(Phaser.BlendModes.ADD);
    const art = this.add.image(W / 2, cy, 'crate').setTint(crate.color).setScale(1.8).setDepth(D + 2);
    const sparks = this.add
      .particles(0, 0, 'spark', {
        speed: { min: 200, max: 900 },
        lifespan: { min: 400, max: 1100 },
        scale: { start: 2.2, end: 0 },
        tint: [crate.color, 0xffffff],
        blendMode: 'ADD',
        emitting: false,
      })
      .setDepth(D + 3);

    // Shake, burst open, then show what was inside.
    this.tweens.add({
      targets: art,
      angle: { from: -6, to: 6 },
      duration: 70,
      yoyo: true,
      repeat: 7,
      onComplete: () => {
        this.cameras.main.flash(220, 255, 255, 255);
        sparks.explode(70, W / 2, cy);
        art.destroy();
        this.tweens.add({ targets: halo, scale: 9, alpha: 0.25, duration: 600 });
        this.add
          .text(W / 2, cy - 40, crate.name.toUpperCase(), { fontFamily: FONT, fontSize: '64px', fontStyle: 'bold', color: '#ffffff' })
          .setOrigin(0.5)
          .setDepth(D + 4)
          .setShadow(0, 0, '#000000', 16, false, true);
        const gridTop = H * 0.4;
        rewardGrid(this, W / 2, gridTop, reward, D + 4, 150);
        const btnY = Math.max(gridTop + rewardGridHeight(reward) + 140, H * 0.78);
        makeButton(this, W / 2, Math.min(btnY, H - L.safeBottom - 100), 'COLLECT', () => this.scene.restart(), {
          depth: D + 5,
          color: crate.color,
        });
      },
    });
  }

  update(_time: number, deltaMs: number): void {
    this.backdrop.update(Math.min(deltaMs, 50) / 1000);
  }
}
