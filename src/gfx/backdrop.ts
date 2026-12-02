import * as Phaser from 'phaser';

export interface Backdrop {
  update(dt: number): void;
}

/** Nebula glow plus two parallax star layers drifting downward. */
export function makeBackdrop(scene: Phaser.Scene, width: number, height: number): Backdrop {
  const add = Phaser.BlendModes.ADD;
  scene.add.image(width * 0.22, height * 0.28, 'glow').setTint(0x5b2a9e).setAlpha(0.4).setScale(9).setBlendMode(add);
  scene.add.image(width * 0.85, height * 0.62, 'glow').setTint(0x1d4fa8).setAlpha(0.35).setScale(11).setBlendMode(add);
  scene.add.image(width * 0.4, height * 0.95, 'glow').setTint(0x7a1f6e).setAlpha(0.25).setScale(8).setBlendMode(add);

  const far = scene.add.tileSprite(0, 0, width, height, 'stars').setOrigin(0).setAlpha(0.5);
  const near = scene.add.tileSprite(0, 0, width, height, 'stars').setOrigin(0).setTileScale(1.7).setAlpha(0.85);
  near.tilePositionX = 190;

  return {
    update(dt: number) {
      far.tilePositionY -= 16 * dt;
      near.tilePositionY -= 26 * dt; // tile-space units; scaled 1.7x on screen
    },
  };
}
