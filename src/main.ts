import * as Phaser from 'phaser';
import { COLORS } from './config';
import { computeGameSize, computeLayout, readSafeAreaInsets, setLayout } from './layout';
import { BootScene } from './scenes/BootScene';
import { CratesScene } from './scenes/CratesScene';
import { GameScene } from './scenes/GameScene';
import { HangarScene } from './scenes/HangarScene';
import { MenuScene } from './scenes/MenuScene';
import { SectorsScene } from './scenes/SectorsScene';

const { width, height } = computeGameSize();
// Convert notch/home-bar insets from CSS pixels into game units.
const cssPerGameUnit = Math.min(window.innerWidth / width, window.innerHeight / height) || 1;
const insets = readSafeAreaInsets();
setLayout(computeLayout(width, height, insets.top / cssPerGameUnit, insets.bottom / cssPerGameUnit));

// iOS Safari ignores user-scalable=no for pinch gestures; block them explicitly.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width,
  height,
  backgroundColor: COLORS.bg,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: { activePointers: 2 },
  render: { antialias: true, powerPreference: 'high-performance' },
  scene: [BootScene, MenuScene, SectorsScene, HangarScene, CratesScene, GameScene],
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    // Offline support is a bonus; the game works without it.
  });
}
