import * as Phaser from 'phaser';

interface Beam {
  pts: number[];
  color: number;
  width: number;
  ttl: number;
  life: number;
}

/** Short-lived glowing polylines: laser ricochets, lightning arcs. */
export class Beams {
  private readonly g: Phaser.GameObjects.Graphics;
  private list: Beam[] = [];

  constructor(scene: Phaser.Scene, depth: number) {
    this.g = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setDepth(depth);
  }

  /** `pts` is a flat [x0, y0, x1, y1, ...] list. */
  add(pts: number[], color: number, width: number, life: number): void {
    if (pts.length >= 4) this.list.push({ pts, color, width, ttl: life, life });
  }

  /** A jagged lightning bolt between two points. */
  lightning(x0: number, y0: number, x1: number, y1: number, color: number, width = 4, life = 0.16): void {
    const pts = [x0, y0];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(3, Math.round(len / 28));
    const nx = -(y1 - y0) / (len || 1);
    const ny = (x1 - x0) / (len || 1);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const j = (Math.random() - 0.5) * 34;
      pts.push(x0 + (x1 - x0) * t + nx * j, y0 + (y1 - y0) * t + ny * j);
    }
    pts.push(x1, y1);
    this.add(pts, color, width, life);
  }

  update(dt: number): void {
    const g = this.g;
    g.clear();
    this.list = this.list.filter((b) => (b.ttl -= dt) > 0);
    for (const b of this.list) {
      const a = b.ttl / b.life;
      this.stroke(b.pts, b.width * 3, b.color, 0.28 * a);
      this.stroke(b.pts, b.width, b.color, 0.9 * a);
      this.stroke(b.pts, Math.max(1.5, b.width * 0.4), 0xffffff, a);
    }
  }

  clear(): void {
    this.list = [];
    this.g.clear();
  }

  private stroke(pts: number[], width: number, color: number, alpha: number): void {
    const g = this.g;
    g.lineStyle(width, color, alpha);
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.strokePath();
  }
}
