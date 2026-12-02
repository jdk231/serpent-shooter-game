import * as Phaser from 'phaser';
import { makeIcons } from '../gfx/icons';
import { makeTextures } from '../gfx/textures';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create(): void {
    makeTextures(this);
    makeIcons(this);
    this.scene.start('menu');
  }
}
