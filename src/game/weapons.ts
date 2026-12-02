import * as Phaser from 'phaser';
import { droneStats, lanceStats, laserStats, singularityStats } from '../logic/upgrades';
import { nearestTarget, type Arena, type Target } from './arena';

const ADD = Phaser.BlendModes.ADD;

/** A special weapon. Each one stays idle until the build unlocks it. */
export interface Weapon {
  update(dt: number, a: Arena): void;
  /** Serpent speed multiplier this weapon imposes right now (1 = none). */
  readonly drag?: number;
  destroy(): void;
}

// ---------------------------------------------------------------------------

/** Fires at the nearest segment, then ricochets to nearby ones. */
export class RicochetLaser implements Weapon {
  private timer = 0.6;

  update(dt: number, a: Arena): void {
    const s = laserStats(a.build);
    if (!s) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    if (!a.targets.length) {
      this.timer = 0.2;
      return;
    }
    this.timer = s.interval;

    let fromX = a.ship.x;
    let fromY = a.ship.y - 60;
    const pts = [fromX, fromY];
    const hit = new Set<number>();
    for (let k = 0; k < s.targets; k++) {
      const t = nearestTarget(a.targets, fromX, fromY, k === 0 ? Infinity : s.range, hit);
      if (!t) break;
      hit.add(t.id);
      pts.push(t.x, t.y);
      a.damage(t.id, s.damage, t.x, t.y);
      fromX = t.x;
      fromY = t.y;
    }
    a.beams.add(pts, 0xff3fa8, 6, 0.2);
  }

  destroy(): void {}
}

// ---------------------------------------------------------------------------

interface Missile {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  targetId: number;
  age: number;
}

/** Drones circle the ship and launch homing missiles with splash damage. */
export class SwarmDrones implements Weapon {
  private drones: { sprite: Phaser.GameObjects.Image; timer: number }[] = [];
  private missiles: Missile[] = [];
  private angle = 0;

  update(dt: number, a: Arena): void {
    const s = droneStats(a.build);
    if (!s) return;
    while (this.drones.length < s.count) {
      const sprite = a.scene.add.image(a.ship.x, a.ship.y, 'drone').setDepth(31);
      this.drones.push({ sprite, timer: 0.3 + Math.random() * s.interval });
    }

    this.angle += dt * 2.2;
    this.drones.forEach((d, i) => {
      const th = this.angle + (i * Math.PI * 2) / this.drones.length;
      d.sprite.setPosition(a.ship.x + Math.cos(th) * 115, a.ship.y + 10 + Math.sin(th) * 50);
      d.timer -= dt;
      if (d.timer <= 0 && a.targets.length) {
        d.timer = s.interval;
        const t = a.targets[Math.floor(Math.random() * a.targets.length)];
        const sprite = a.scene.add.image(d.sprite.x, d.sprite.y, 'missile').setBlendMode(ADD).setDepth(26);
        this.missiles.push({ sprite, vx: (Math.random() - 0.5) * 500, vy: -500, targetId: t.id, age: 0 });
      }
    });

    const speed = 950;
    this.missiles = this.missiles.filter((m) => {
      m.age += dt;
      let t: Target | undefined = a.targetById(m.targetId);
      if (!t) {
        t = nearestTarget(a.targets, m.sprite.x, m.sprite.y);
        if (t) m.targetId = t.id;
      }
      if (t) {
        const dx = t.x - m.sprite.x;
        const dy = t.y - m.sprite.y;
        const len = Math.hypot(dx, dy) || 1;
        const k = Math.min(1, 7 * dt);
        m.vx += ((dx / len) * speed - m.vx) * k;
        m.vy += ((dy / len) * speed - m.vy) * k;
        if (len < t.r + 12) {
          this.explode(a, m, t, s.damage, s.splashRadius, s.splashFraction);
          return false;
        }
      }
      m.sprite.x += m.vx * dt;
      m.sprite.y += m.vy * dt;
      m.sprite.rotation = Math.atan2(m.vy, m.vx) + Math.PI / 2;
      if (m.age > 3 || m.sprite.y < -80) {
        m.sprite.destroy();
        return false;
      }
      return true;
    });
  }

  private explode(a: Arena, m: Missile, t: Target, damage: number, radius: number, splash: number): void {
    const x = m.sprite.x;
    const y = m.sprite.y;
    m.sprite.destroy();
    a.burst('boom', x, y);
    // Collect first: damaging can remove targets from the live list.
    const splashed = a.targets.filter((o) => o.id !== t.id && (o.x - x) ** 2 + (o.y - y) ** 2 <= radius * radius);
    a.damage(t.id, damage, x, y);
    for (const o of splashed) a.damage(o.id, damage * splash, o.x, o.y);
  }

  destroy(): void {
    this.drones.forEach((d) => d.sprite.destroy());
    this.missiles.forEach((m) => m.sprite.destroy());
    this.drones = [];
    this.missiles = [];
  }
}

// ---------------------------------------------------------------------------

interface Well {
  core: Phaser.GameObjects.Image;
  halo: Phaser.GameObjects.Image;
  x: number;
  y: number;
  t: number;
  tick: number;
}

/** Throws a mini black hole at the front of the serpent; it shreds and slows. */
export class Singularity implements Weapon {
  private timer = 2;
  private shot: { sprite: Phaser.GameObjects.Image; tx: number; ty: number } | null = null;
  private wells: Well[] = [];

  get drag(): number {
    return this.wells.length ? 0.4 : 1;
  }

  update(dt: number, a: Arena): void {
    const s = singularityStats(a.build);
    if (!s) return;

    this.timer -= dt;
    if (this.timer <= 0 && !this.shot && a.targets.length) {
      this.timer = s.interval;
      // Aim at whatever is closest to breaking through.
      const front = a.targets.reduce((best, t) => (t.d > best.d ? t : best));
      const sprite = a.scene.add.image(a.ship.x, a.ship.y - 60, 'glow').setTint(0xb07bff).setScale(0.5).setBlendMode(ADD).setDepth(27);
      this.shot = { sprite, tx: front.x, ty: front.y };
    }

    if (this.shot) {
      const sh = this.shot;
      const dx = sh.tx - sh.sprite.x;
      const dy = sh.ty - sh.sprite.y;
      const len = Math.hypot(dx, dy);
      const step = 1400 * dt;
      if (len <= step) {
        sh.sprite.destroy();
        this.shot = null;
        this.open(a, sh.tx, sh.ty, s.duration, s.radius);
        a.pushBack(s.push);
      } else {
        sh.sprite.x += (dx / len) * step;
        sh.sprite.y += (dy / len) * step;
      }
    }

    this.wells = this.wells.filter((w) => {
      w.t -= dt;
      w.tick -= dt;
      w.core.rotation -= 5 * dt;
      const grow = Math.min(1, (s.duration - w.t) * 4);
      const fade = Math.min(1, w.t * 3);
      w.core.setScale((s.radius / 110) * grow * (0.95 + 0.05 * Math.sin(w.t * 20))).setAlpha(fade);
      w.halo.setScale((s.radius / 40) * grow).setAlpha(0.55 * fade);
      if (w.tick <= 0) {
        w.tick = 0.2;
        const caught = a.targets.filter((t) => (t.x - w.x) ** 2 + (t.y - w.y) ** 2 <= (s.radius + t.r) ** 2);
        for (const t of caught) a.damage(t.id, s.dps * 0.2, t.x, t.y);
      }
      if (w.t <= 0) {
        w.core.destroy();
        w.halo.destroy();
        return false;
      }
      return true;
    });
  }

  private open(a: Arena, x: number, y: number, duration: number, radius: number): void {
    a.burst('void', x, y);
    const halo = a.scene.add.image(x, y, 'glow').setTint(0x7a3cff).setBlendMode(ADD).setDepth(18);
    const core = a.scene.add.image(x, y, 'wormhole').setDepth(19).setScale(radius / 110);
    this.wells.push({ core, halo, x, y, t: duration, tick: 0 });
  }

  destroy(): void {
    this.shot?.sprite.destroy();
    this.shot = null;
    this.wells.forEach((w) => {
      w.core.destroy();
      w.halo.destroy();
    });
    this.wells = [];
  }
}

// ---------------------------------------------------------------------------

/** A periodic piercing beam straight up from the ship. */
export class NovaLance implements Weapon {
  private timer = 3;
  private active = 0;
  private tick = 0;
  private g: Phaser.GameObjects.Graphics | null = null;

  update(dt: number, a: Arena): void {
    const s = lanceStats(a.build);
    if (!s) return;
    this.g ??= a.scene.add.graphics().setBlendMode(ADD).setDepth(24);
    const g = this.g;
    g.clear();

    if (this.active <= 0) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = s.interval;
        this.active = s.duration;
        this.tick = 0;
      }
      return;
    }

    this.active -= dt;
    this.tick -= dt;
    const x = a.ship.x;
    const top = 0;
    const bottom = a.ship.y - 60;
    const fade = Math.min(1, this.active * 5, (s.duration - this.active) * 10);
    const flicker = 0.85 + Math.random() * 0.15;
    g.fillStyle(0x4fd8ff, 0.22 * fade * flicker);
    g.fillRect(x - s.width * 0.75, top, s.width * 1.5, bottom - top);
    g.fillStyle(0x9ff0ff, 0.55 * fade * flicker);
    g.fillRect(x - s.width / 2, top, s.width, bottom - top);
    g.fillStyle(0xffffff, 0.95 * fade);
    g.fillRect(x - s.width / 6, top, s.width / 3, bottom - top);

    if (this.tick <= 0) {
      this.tick = 0.1;
      const caught = a.targets.filter((t) => Math.abs(t.x - x) <= s.width / 2 + t.r && t.y < bottom);
      for (const t of caught) a.damage(t.id, s.dps * 0.1, t.x, t.y + t.r * 0.5);
    }
  }

  destroy(): void {
    this.g?.destroy();
    this.g = null;
  }
}
