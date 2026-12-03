import * as Phaser from 'phaser';
import { FONT } from '../config';

export interface ButtonOptions {
  width?: number;
  height?: number;
  color?: number;
  fontSize?: number;
  depth?: number;
  /** Texture shown to the left of the label (e.g. 'coin'). */
  icon?: string;
  iconScale?: number;
  /** Greyed out; taps do nothing. */
  disabled?: boolean;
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
  const color = opts.disabled ? 0x4a5078 : (opts.color ?? 0x4fd8ff);
  const r = Math.min(30, h / 2);

  const g = scene.add.graphics();
  g.fillStyle(color, opts.disabled ? 0.1 : 0.16);
  g.fillRoundedRect(-w / 2, -h / 2, w, h, r);
  g.lineStyle(opts.disabled ? 3 : 5, color, 1);
  g.strokeRoundedRect(-w / 2, -h / 2, w, h, r);

  const text = scene.add
    .text(0, 0, label, {
      fontFamily: FONT,
      fontSize: `${opts.fontSize ?? 50}px`,
      fontStyle: 'bold',
      color: opts.disabled ? '#6b7299' : '#ffffff',
    })
    .setOrigin(0.5);
  const parts: Phaser.GameObjects.GameObject[] = [g, text];

  if (opts.icon) {
    const icon = scene.add.image(0, 0, opts.icon).setScale(opts.iconScale ?? 0.7);
    if (opts.disabled) icon.setAlpha(0.5);
    const gapX = 12;
    const total = icon.displayWidth + gapX + text.width;
    icon.setX(-total / 2 + icon.displayWidth / 2);
    text.setX(-total / 2 + icon.displayWidth + gapX + text.width / 2);
    parts.push(icon);
  }

  const zone = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: !opts.disabled });
  parts.push(zone);
  const container = scene.add.container(x, y, parts).setDepth(opts.depth ?? 0);
  if (opts.disabled) return container;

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
    // Run after Phaser finishes dispatching this tap: the handler may destroy
    // this button (closing a dialog, rebuilding a panel, changing scene).
    queueMicrotask(onClick);
  });
  return container;
}
