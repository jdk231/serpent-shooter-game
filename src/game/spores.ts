import * as Phaser from 'phaser';

interface Spore {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  vx: number;
  vy: number;
}

/** The serpent's counter-attack: glowing spores lobbed at the ship. */
export class Spores {
  private pool: Spore[] = [];
  private timer: number;

  constructor(
    scene: Phaser.Scene,
    private readonly interval: number,
    private readonly speed: number,
    private readonly bounds: { width: number; height: number },
    /** Spores per shot, fired in a fan. */
    private readonly volley = 1,
  ) {
    this.timer = interval * 1.5; // a moment of calm at the start
    for (let i = 0; i < 60; i++) {
      const sprite = scene.add.image(-100, -100, 'spore').setBlendMode(Phaser.BlendModes.ADD).setDepth(35).setVisible(false);
      this.pool.push({ sprite, active: false, vx: 0, vy: 0 });
    }
  }

  /**
   * @param origins where spores may launch from (visible serpent parts)
   * @returns true if a spore hit the ship this frame
   */
  update(dt: number, origins: readonly { x: number; y: number }[], ship: { x: number; y: number }, hitRadius: number): boolean {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = this.interval * (0.7 + Math.random() * 0.6);
      // Only launch from parts well above the ship so there's time to react.
      const usable = origins.filter((o) => o.y < ship.y - 450);
      if (usable.length) this.launch(usable[Math.floor(Math.random() * usable.length)], ship);
    }

    let hit = false;
    for (const s of this.pool) {
      if (!s.active) continue;
      s.sprite.x += s.vx * dt;
      s.sprite.y += s.vy * dt;
      s.sprite.rotation += 6 * dt;
      const dx = s.sprite.x - ship.x;
      const dy = s.sprite.y - ship.y;
      if (dx * dx + dy * dy <= hitRadius * hitRadius) {
        hit = true;
        this.kill(s);
        continue;
      }
      const { x, y } = s.sprite;
      if (y > this.bounds.height + 60 || y < -60 || x < -60 || x > this.bounds.width + 60) this.kill(s);
    }
    return hit;
  }

  clear(): void {
    this.pool.forEach((s) => this.kill(s));
  }

  private launch(from: { x: number; y: number }, ship: { x: number; y: number }): void {
    const aim = Math.atan2(ship.y - from.y, ship.x - from.x);
    for (let k = 0; k < this.volley; k++) {
      const s = this.pool.find((p) => !p.active);
      if (!s) return;
      const a = aim + (k - (this.volley - 1) / 2) * 0.24;
      s.active = true;
      s.vx = Math.cos(a) * this.speed;
      s.vy = Math.sin(a) * this.speed;
      s.sprite.setPosition(from.x, from.y).setVisible(true);
    }
  }

  private kill(s: Spore): void {
    s.active = false;
    s.sprite.setVisible(false);
  }
}
