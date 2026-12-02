import * as Phaser from 'phaser';
import { FONT } from '../config';
import { makeBackdrop, type Backdrop } from '../gfx/backdrop';
import { getLayout } from '../layout';
import { loadSave, writeSave } from '../logic/save';
import { makeButton } from '../ui/button';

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

    const title = this.add
      .text(W / 2, H * 0.2, 'STAR\nSERPENT', {
        fontFamily: FONT,
        fontSize: '150px',
        fontStyle: 'bold',
        color: '#e9fbff',
        align: 'center',
        lineSpacing: -20,
      })
      .setOrigin(0.5);
    title.setShadow(0, 0, '#4fd8ff', 30, false, true);

    this.add
      .text(W / 2, H * 0.2 + 190, 'working title', { fontFamily: FONT, fontSize: '30px', color: '#8a93c9' })
      .setOrigin(0.5);

    this.add
      .text(W / 2, H * 0.58, `SECTOR ${save.sector}`, {
        fontFamily: FONT,
        fontSize: '56px',
        fontStyle: 'bold',
        color: '#ffc93c',
      })
      .setOrigin(0.5);

    makeButton(this, W / 2, H * 0.58 + 140, 'LAUNCH', () => this.scene.start('game', { sector: save.sector }));

    this.add
      .text(
        W / 2,
        H * 0.58 + 330,
        'Drag anywhere to fly — you fire automatically.\n' +
          'Destroy the serpent before it crosses the red line.\n' +
          'Catch falling cargo to pick upgrades. Dodge the spores!',
        { fontFamily: FONT, fontSize: '34px', color: '#aab4e8', align: 'center', lineSpacing: 14 },
      )
      .setOrigin(0.5, 0);

    if (save.sector > 1) {
      makeButton(
        this,
        W / 2,
        H - L.safeBottom - 110,
        'Restart from Sector 1',
        () => {
          writeSave({ sector: 1, bestSector: save.bestSector });
          this.scene.restart();
        },
        { width: 520, height: 90, fontSize: 32, color: 0x8a93c9 },
      );
    }
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs, 50) / 1000;
    this.backdrop.update(dt);
    this.t += dt;
    const W = getLayout().width;
    const H = getLayout().height;
    const baseY = H * 0.43;
    for (let i = 0; i < this.orbs.length; i++) {
      const u = this.t * 0.18 - i * 0.045;
      const x = ((u % 1.4) + 1.4) % 1.4; // 0..1.4 wraps, so it swims off-screen and back
      const px = (x - 0.2) * W;
      const py = baseY + Math.sin(u * 9) * 70;
      this.orbs[i].setPosition(px, py);
      if (i === 0) {
        const dx = W * 0.18;
        const dy = Math.cos(u * 9) * 70 * 9 * 0.18;
        this.orbs[i].setRotation(Math.atan2(dy, dx));
      }
    }
  }
}
