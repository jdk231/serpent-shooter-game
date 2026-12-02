import * as Phaser from 'phaser';
import { FONT } from '../config';
import { WEAPON_MAX_LEVEL } from '../logic/balance';
import { RARITY_INFO, type Build, type Offer } from '../logic/upgrades';
import { makeButton } from './button';

export interface PickerHandlers {
  onPick(offer: Offer): void;
  onReroll(): void;
}

const CARD_W = 320;
const CARD_H = 600;
const DEPTH = 300;
/** Ignore taps for a moment after opening so a stray touch can't pick a card. */
const INPUT_DELAY_MS = 400;

/** Full-screen "choose 1 of 3" overlay. The game is paused while it's open. */
export class UpgradePicker {
  private root: Phaser.GameObjects.Container | null = null;
  private readyAt = 0;

  constructor(private readonly scene: Phaser.Scene) {}

  get isOpen(): boolean {
    return this.root !== null;
  }

  show(offers: readonly Offer[], build: Build, rerollsLeft: number, handlers: PickerHandlers, animate = true): void {
    this.hide();
    const scene = this.scene;
    const W = scene.scale.width;
    const H = scene.scale.height;
    const root = scene.add.container(0, 0).setDepth(DEPTH);
    this.root = root;
    this.readyAt = scene.time.now + (animate ? INPUT_DELAY_MS : 150);

    // Dim + swallow taps behind the overlay.
    root.add(scene.add.rectangle(0, 0, W, H, 0x02030a, 0.82).setOrigin(0).setInteractive());

    const titleY = H * 0.47 - CARD_H / 2 - 150;
    root.add(
      scene.add
        .text(W / 2, titleY, 'CARGO SECURED', { fontFamily: FONT, fontSize: '72px', fontStyle: 'bold', color: '#ffd75a' })
        .setOrigin(0.5)
        .setShadow(0, 0, '#ffb000', 24, false, true),
    );
    root.add(
      scene.add
        .text(W / 2, titleY + 70, 'Choose an upgrade', { fontFamily: FONT, fontSize: '36px', color: '#aab4e8' })
        .setOrigin(0.5),
    );

    offers.forEach((offer, i) => {
      const x = W / 2 + (i - (offers.length - 1) / 2) * (CARD_W + 22);
      const card = this.card(offer, build, x, H * 0.47, () => {
        if (scene.time.now < this.readyAt) return;
        handlers.onPick(offer);
      });
      root.add(card);
      if (animate) {
        card.setScale(0.6).setAlpha(0);
        scene.tweens.add({ targets: card, scale: 1, alpha: 1, duration: 260, delay: i * 80, ease: 'Back.Out' });
      }
    });

    const rerollY = H * 0.47 + CARD_H / 2 + 110;
    if (rerollsLeft > 0) {
      root.add(
        makeButton(
          scene,
          W / 2,
          rerollY,
          `↻  REROLL  (${rerollsLeft} left)`,
          () => {
            if (scene.time.now < this.readyAt) return;
            handlers.onReroll();
          },
          { width: 560, height: 104, fontSize: 40, color: 0xc85cff },
        ),
      );
    } else {
      root.add(
        scene.add
          .text(W / 2, rerollY, 'No rerolls left this sector', { fontFamily: FONT, fontSize: '32px', color: '#6b7299' })
          .setOrigin(0.5),
      );
    }
  }

  hide(): void {
    if (!this.root) return;
    // Stop looping tweens (legendary glow) before their targets disappear.
    const kill = (o: Phaser.GameObjects.GameObject) => {
      this.scene.tweens.killTweensOf(o);
      if (o instanceof Phaser.GameObjects.Container) o.list.forEach(kill);
    };
    kill(this.root);
    this.root.destroy();
    this.root = null;
  }

  private card(offer: Offer, build: Build, x: number, y: number, onTap: () => void): Phaser.GameObjects.Container {
    const scene = this.scene;
    const info = RARITY_INFO[offer.rarity];
    const { def, rarity } = offer;
    const top = -CARD_H / 2;
    const parts: Phaser.GameObjects.GameObject[] = [];

    const glow = scene.add
      .image(0, 0, 'glow')
      .setTint(info.color)
      .setScale(5.2, 7)
      .setAlpha(rarity === 'common' ? 0.12 : rarity === 'legendary' ? 0.55 : 0.32)
      .setBlendMode(Phaser.BlendModes.ADD);
    if (rarity === 'legendary') {
      scene.tweens.add({ targets: glow, alpha: 0.85, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
    parts.push(glow);

    const g = scene.add.graphics();
    g.fillStyle(0x0b0f24, 0.97);
    g.fillRoundedRect(-CARD_W / 2, top, CARD_W, CARD_H, 26);
    g.fillStyle(info.color, 0.25);
    g.fillRoundedRect(-CARD_W / 2, top, CARD_W, 70, { tl: 26, tr: 26, bl: 0, br: 0 });
    g.lineStyle(rarity === 'common' ? 3 : 5, info.color, 1);
    g.strokeRoundedRect(-CARD_W / 2, top, CARD_W, CARD_H, 26);
    parts.push(g);

    parts.push(
      scene.add
        .text(0, top + 35, info.label, { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: info.css })
        .setOrigin(0.5),
    );

    // Tag: NEW WEAPON or level change for weapon cards.
    if (def.weapon) {
      const level = build.weapons[def.weapon];
      const next = Math.min(WEAPON_MAX_LEVEL, level + (def.levelGain?.(rarity) ?? 1));
      const tag = level === 0 ? 'NEW WEAPON' : `LV ${level} → ${next}`;
      parts.push(
        scene.add
          .text(0, top + 108, tag, {
            fontFamily: FONT,
            fontSize: '26px',
            fontStyle: 'bold',
            color: level === 0 ? '#0b0f24' : '#ffffff',
            backgroundColor: level === 0 ? '#ffd75a' : '#3a2f6e',
            padding: { x: 14, y: 6 },
          })
          .setOrigin(0.5),
      );
    }

    parts.push(scene.add.image(0, top + 220, `icon-${def.id}`));
    parts.push(
      scene.add
        .text(0, top + 330, def.name, {
          fontFamily: FONT,
          fontSize: '38px',
          fontStyle: 'bold',
          color: '#ffffff',
          align: 'center',
          wordWrap: { width: CARD_W - 30 },
        })
        .setOrigin(0.5),
    );
    parts.push(
      scene.add
        .text(0, top + 385, def.describe(build, rarity), {
          fontFamily: FONT,
          fontSize: '27px',
          color: '#c6cff5',
          align: 'center',
          lineSpacing: 6,
          wordWrap: { width: CARD_W - 36 },
        })
        .setOrigin(0.5, 0),
    );

    const zone = scene.add.zone(0, 0, CARD_W, CARD_H).setInteractive({ useHandCursor: true });
    parts.push(zone);
    const card = scene.add.container(x, y, parts);

    let pressed = false;
    zone.on('pointerdown', () => {
      if (scene.time.now < this.readyAt) return;
      pressed = true;
      card.setScale(0.96);
    });
    zone.on('pointerout', () => {
      pressed = false;
      card.setScale(1);
    });
    zone.on('pointerup', () => {
      card.setScale(1);
      if (!pressed) return;
      pressed = false;
      onTap();
    });
    return card;
  }
}
