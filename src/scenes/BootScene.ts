import * as Phaser from 'phaser';
import { makeTextures } from '../gfx/textures';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  create(): void {
    makeTextures(this);
    this.scene.start('menu');
  }
}
