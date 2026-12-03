import * as Phaser from 'phaser';
import { FONT } from '../config';
import { makeBackdrop, type Backdrop } from '../gfx/backdrop';
import { getLayout } from '../layout';
import { DIFFICULTIES, DIFFICULTY_ORDER } from '../logic/difficulty';
import { levelConfig, SECTOR_COUNT } from '../logic/levels';
import { anyUpgradeReady, campaignComplete, loadSave, nextSector, totalStars } from '../logic/save';
import { getSettings, updateSettings } from '../logic/settings';
import { SHAPE_NAMES } from '../logic/shapes';
import { makeButton } from '../ui/button';
import { openSettings } from '../ui/overlays';
import { currencyBar, starRow } from '../ui/widgets';

export class MenuScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  private orbs: Phaser.GameObjects.Image[] = [];
  private t = 0;

  constructor() {
    super('menu');
  }

  create(): void {
    const L = getLayout();
    const W = L.width;
    const H = L.height;
    const save = loadSave();
    this.backdrop = makeBackdrop(this, W, H);
    this.orbs = [];
    this.t = 0;
    currencyBar(this, save);
    makeButton(
      this,
      100,
      L.hudY,
      '⚙',
      () => openSettings(this, { depth: 500, allowReset: true, onReset: () => this.scene.restart() }),
      { width: 130, height: 96, fontSize: 56, color: 0x8a93c9, depth: 60 },
    );

    // A little serpent swimming across the title screen.
    for (let i = 0; i < 14; i++) {
      const tint = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(0xff4fd8),
        Phaser.Display.Color.ValueToColor(0x5a8cff),
        13,
        i,
      );
      this.orbs.push(
        this.add
          .image(0, 0, i === 0 ? 'head' : 'orb')
          .setTint(i === 0 ? 0xffffff : Phaser.Display.Color.GetColor(tint.r, tint.g, tint.b))
          .setScale(i === 0 ? 0.9 : 0.85 - i * 0.025)
          .setDepth(-i),
      );
    }

    const titleY = Math.max(H * 0.17, L.hudY + 250);
    const title = this.add
      .text(W / 2, titleY, 'STAR\nSERPENT', {
        fontFamily: FONT,
        fontSize: '150px',
        fontStyle: 'bold',
        color: '#e9fbff',
        align: 'center',
        lineSpacing: -20,
      })
      .setOrigin(0.5);
    title.setShadow(0, 0, '#4fd8ff', 30, false, true);

    // --- Next sector card ---------------------------------------------
    const sector = nextSector(save);
    const level = levelConfig(sector);
    const done = campaignComplete(save);
    const cardY = Math.max(H * 0.47, titleY + 420);
    if (done) {
      this.add
        .text(W / 2, cardY - 150, `ALL ${SECTOR_COUNT} SECTORS CLEARED  ★ ${totalStars(save)}/${SECTOR_COUNT * 3}`, {
          fontFamily: FONT,
          fontSize: '32px',
          fontStyle: 'bold',
          color: '#3ddc84',
        })
        .setOrigin(0.5);
    }
    const sectorText = this.add
      .text(W / 2, cardY - 70, `SECTOR ${sector}`, { fontFamily: FONT, fontSize: '64px', fontStyle: 'bold', color: '#ffc93c' })
      .setOrigin(0.5);
    this.add
      .text(W / 2 + sectorText.width / 2 + 14, cardY - 62, `/ ${SECTOR_COUNT}`, { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: '#8a6a2a' })
      .setOrigin(0, 0.5);
    const boss = level.serpent.boss;
    this.add
      .text(W / 2, cardY + 4, `${boss ? 'BOSS · ' : ''}${level.serpent.name} · ${SHAPE_NAMES[level.shape]}`, {
        fontFamily: FONT,
        fontSize: '34px',
        fontStyle: 'bold',
        color: boss ? '#ff7a8f' : '#c9a3ff',
      })
      .setOrigin(0.5);
    const best = save.stars[sector] ?? 0;
    if (best > 0) starRow(this, W / 2, cardY + 62, best, 0.4);

    makeButton(this, W / 2, cardY + 190, 'LAUNCH', () => this.scene.start('game', { sector }));

    // --- Difficulty -----------------------------------------------------
    const diffY = cardY + 340;
    const current = getSettings().difficulty;
    const segW = 300;
    DIFFICULTY_ORDER.forEach((id, i) => {
      const d = DIFFICULTIES[id];
      const on = id === current;
      makeButton(
        this,
        W / 2 + (i - 1) * (segW + 20),
        diffY,
        d.label,
        () => {
          if (on) return;
          updateSettings({ difficulty: id });
          this.scene.restart();
        },
        { width: segW, height: 92, fontSize: 36, color: on ? d.color : 0x3a4064 },
      );
    });
    this.add
      .text(W / 2, diffY + 76, DIFFICULTIES[current].blurb, { fontFamily: FONT, fontSize: '28px', color: '#8a93c9' })
      .setOrigin(0.5);

    // --- Navigation ----------------------------------------------------
    const navY = Math.min(diffY + 220, H - L.safeBottom - 110);
    const navW = 310;
    const nav: [string, string, number][] = [
      ['SECTORS', 'sectors', 0x8f7bff],
      ['HANGAR', 'hangar', 0x4fd8ff],
      ['CRATES', 'crates', 0xffc93c],
    ];
    nav.forEach(([label, key, color], i) => {
      const x = W / 2 + (i - 1) * (navW + 24);
      makeButton(this, x, navY, label, () => this.scene.start(key), { width: navW, height: 110, fontSize: 38, color });
    });
    if (anyUpgradeReady(save)) {
      // "Upgrade ready" badge on the hangar button.
      const bx = W / 2 + navW / 2 - 14;
      const badge = this.add.circle(bx, navY - 50, 20, 0xff3355).setStrokeStyle(4, 0xffffff);
      this.add.text(bx, navY - 51, '!', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5);
      this.tweens.add({ targets: badge, scale: 1.2, duration: 500, yoyo: true, repeat: -1 });
    }

    // Short how-to, only if there's room under the buttons.
    const helpY = navY + 110;
    if (helpY + 80 < H - L.safeBottom - 20) {
      this.add
        .text(W / 2, helpY, 'Drag anywhere to fly. You fire automatically.\nCatch falling cargo for upgrades. Dodge the spores!', {
          fontFamily: FONT,
          fontSize: '30px',
          color: '#6b7299',
          align: 'center',
          lineSpacing: 12,
        })
        .setOrigin(0.5, 0);
    }
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs, 50) / 1000;
    this.backdrop.update(dt);
    this.t += dt;
    const W = getLayout().width;
    const H = getLayout().height;
    const baseY = Math.max(H * 0.17, getLayout().hudY + 250) + 230;
    for (let i = 0; i < this.orbs.length; i++) {
      const u = this.t * 0.18 - i * 0.045;
      const x = ((u % 1.4) + 1.4) % 1.4; // 0..1.4 wraps, so it swims off-screen and back
      const px = (x - 0.2) * W;
      const py = baseY + Math.sin(u * 9) * 60;
      this.orbs[i].setPosition(px, py);
      if (i === 0) {
        const dx = W * 0.18;
        const dy = Math.cos(u * 9) * 60 * 9 * 0.18;
        this.orbs[i].setRotation(Math.atan2(dy, dx));
      }
    }
  }
}
