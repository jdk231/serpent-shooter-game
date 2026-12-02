import * as Phaser from 'phaser';
import { FONT } from '../config';

export interface ButtonOptions {
  width?: number;
  height?: number;
  color?: number;
  fontSize?: number;
  depth?: number;
}

/** A rounded neon button that fires on release, with a press-down animation. */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  onClick: () => void,
  opts: ButtonOptions = {},
): Phaser.GameObjects.Container {
  const w = opts.width ?? 560;
  const h = opts.height ?? 128;
  const color = opts.color ?? 0x4fd8ff;

  const g = scene.add.graphics();
  g.fillStyle(color, 0.16);
  g.fillRoundedRect(-w / 2, -h / 2, w, h, 30);
  g.lineStyle(5, color, 1);
  g.strokeRoundedRect(-w / 2, -h / 2, w, h, 30);

  const text = scene.add
    .text(0, 0, label, { fontFamily: FONT, fontSize: `${opts.fontSize ?? 50}px`, fontStyle: 'bold', color: '#ffffff' })
    .setOrigin(0.5);

  const zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
  const container = scene.add.container(x, y, [g, text, zone]).setDepth(opts.depth ?? 0);

  let pressed = false;
  zone.on('pointerdown', () => {
    pressed = true;
    container.setScale(0.95);
  });
  zone.on('pointerout', () => {
    pressed = false;
    container.setScale(1);
  });
  zone.on('pointerup', () => {
    container.setScale(1);
    if (!pressed) return;
    pressed = false;
    onClick();
  });
  return container;
}
