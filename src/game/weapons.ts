import * as Phaser from 'phaser';
import {
  droneStats,
  lanceStats,
  laserStats,
  mortarStats,
  railStats,
  singularityStats,
  starfallStats,
  wingStats,
} from '../logic/upgrades';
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
  private dragMult = 1;

  get drag(): number {
    return this.wells.length ? this.dragMult : 1;
  }

  update(dt: number, a: Arena): void {
    const s = singularityStats(a.build);
    if (!s) return;
    this.dragMult = s.drag;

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

// ---------------------------------------------------------------------------

interface Bolt {
  sprite: Phaser.GameObjects.Image;
  damage: number;
}

/** Two wing guns firing straight up beside the blaster. */
export class WingCannons implements Weapon {
  private timer = 0.3;
  private bolts: Bolt[] = [];

  update(dt: number, a: Arena): void {
    const s = wingStats(a.build);
    if (!s) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer += s.interval;
      for (const side of [-1, 1]) {
        const sprite = a.scene.add
          .image(a.ship.x + side * s.offset, a.ship.y - 10, 'bullet')
          .setTint(0x9dff7a)
          .setScale(0.7)
          .setBlendMode(ADD)
          .setDepth(25);
        this.bolts.push({ sprite, damage: s.damage });
      }
    }
    const step = 1500 * dt;
    this.bolts = this.bolts.filter((b) => {
      const y0 = b.sprite.y;
      b.sprite.y -= step;
      const x = b.sprite.x;
      // Anything the bolt passed this frame (it moves fast).
      const hit = a.targets.find((t) => Math.abs(t.x - x) <= t.r + 8 && t.y <= y0 + t.r && t.y >= b.sprite.y - t.r);
      if (hit) {
        a.damage(hit.id, b.damage, x, hit.y + hit.r * 0.6);
        b.sprite.destroy();
        return false;
      }
      if (b.sprite.y < -60) {
        b.sprite.destroy();
        return false;
      }
      return true;
    });
  }

  destroy(): void {
    this.bolts.forEach((b) => b.sprite.destroy());
    this.bolts = [];
  }
}

// ---------------------------------------------------------------------------

interface Shell {
  sprite: Phaser.GameObjects.Image;
  x0: number;
  y0: number;
  targetId: number;
  tx: number;
  ty: number;
  t: number;
  flight: number;
}

/** Lobs flak shells at the segment closest to breaking through; they burst on impact. */
export class FlakMortar implements Weapon {
  private timer = 1;
  private shells: Shell[] = [];

  update(dt: number, a: Arena): void {
    const s = mortarStats(a.build);
    if (!s) return;
    this.timer -= dt;
    if (this.timer <= 0 && a.targets.length) {
      this.timer = s.interval;
      const front = a.targets.reduce((best, t) => (t.d > best.d ? t : best));
      const sprite = a.scene.add.image(a.ship.x, a.ship.y - 40, 'glow').setTint(0xff8a3c).setScale(0.32).setBlendMode(ADD).setDepth(27);
      const flight = 0.45 + Math.min(0.35, Math.abs(a.ship.y - front.y) / 3000);
      this.shells.push({ sprite, x0: a.ship.x, y0: a.ship.y - 40, targetId: front.id, tx: front.x, ty: front.y, t: 0, flight });
    } else if (this.timer <= 0) {
      this.timer = 0.2;
    }

    this.shells = this.shells.filter((sh) => {
      sh.t += dt;
      // Follow the target while it moves.
      const t = a.targetById(sh.targetId);
      if (t) {
        sh.tx = t.x;
        sh.ty = t.y;
      }
      const k = Math.min(1, sh.t / sh.flight);
      const arcH = 160 * Math.sin(Math.PI * k);
      sh.sprite.setPosition(sh.x0 + (sh.tx - sh.x0) * k, sh.y0 + (sh.ty - sh.y0) * k - arcH).setScale(0.32 + 0.12 * Math.sin(Math.PI * k));
      if (k < 1) return true;
      sh.sprite.destroy();
      a.burst('boom', sh.tx, sh.ty);
      const r2 = s.radius * s.radius;
      const caught = a.targets.filter((o) => (o.x - sh.tx) ** 2 + (o.y - sh.ty) ** 2 <= r2);
      for (const o of caught) a.damage(o.id, o.id === sh.targetId ? s.damage : s.damage * s.splashFraction, o.x, o.y);
      return false;
    });
  }

  destroy(): void {
    this.shells.forEach((s) => s.sprite.destroy());
    this.shells = [];
  }
}

// ---------------------------------------------------------------------------

/** Charges up, then fires a slug that punches through every segment in a line. */
export class RailDriver implements Weapon {
  private timer = 2;
  private charge: Phaser.GameObjects.Image | null = null;

  update(dt: number, a: Arena): void {
    const s = railStats(a.build);
    if (!s) return;
    this.charge ??= a.scene.add.image(0, 0, 'glow').setTint(0x7fffd4).setBlendMode(ADD).setDepth(31);
    this.timer -= dt;
    const charging = Math.max(0, 1 - this.timer / 0.8);
    this.charge
      .setPosition(a.ship.x, a.ship.y - 70)
      .setScale(0.2 + 0.5 * charging)
      .setAlpha(charging * (0.7 + 0.3 * Math.random()));
    if (this.timer > 0) return;
    if (!a.targets.length) {
      this.timer = 0.2;
      return;
    }
    this.timer = s.interval;

    // Aim at the segment closest to breaking through.
    const front = a.targets.reduce((best, t) => (t.d > best.d ? t : best));
    const x0 = a.ship.x;
    const y0 = a.ship.y - 70;
    let dx = front.x - x0;
    let dy = front.y - y0;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const reach = 3000;
    const caught = a.targets.filter((t) => {
      const along = (t.x - x0) * dx + (t.y - y0) * dy;
      if (along < 0) return false;
      const off = Math.abs((t.x - x0) * dy - (t.y - y0) * dx);
      return off <= s.width / 2 + t.r;
    });
    a.beams.add([x0, y0, x0 + dx * reach, y0 + dy * reach], 0x7fffd4, s.width, 0.22);
    a.beams.add([x0, y0, x0 + dx * reach, y0 + dy * reach], 0xffffff, s.width / 3, 0.22);
    for (const t of caught) a.damage(t.id, s.damage, t.x, t.y);
    a.burst('hit', x0, y0);
  }

  destroy(): void {
    this.charge?.destroy();
    this.charge = null;
  }
}

// ---------------------------------------------------------------------------

interface Meteor {
  sprite: Phaser.GameObjects.Image;
  tail: Phaser.GameObjects.Image;
  targetId: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
}

/** Meteors rain down on random segments and explode. */
export class Starfall implements Weapon {
  private timer = 2;
  private meteors: Meteor[] = [];

  update(dt: number, a: Arena): void {
    const s = starfallStats(a.build);
    if (!s) return;
    this.timer -= dt;
    if (this.timer <= 0 && a.targets.length) {
      this.timer = s.interval;
      for (let k = 0; k < s.meteors; k++) {
        const t = a.targets[Math.floor(Math.random() * a.targets.length)];
        const x = t.x + (Math.random() - 0.5) * 300;
        const y = -80 - k * 120;
        const tail = a.scene.add.image(x, y, 'glow').setTint(0xff6a2a).setScale(0.5, 1.4).setBlendMode(ADD).setDepth(26);
        const sprite = a.scene.add.image(x, y, 'glow').setTint(0xfff2b0).setScale(0.38).setBlendMode(ADD).setDepth(27);
        this.meteors.push({ sprite, tail, targetId: t.id, x, y, tx: t.x, ty: t.y });
      }
    } else if (this.timer <= 0) {
      this.timer = 0.2;
    }

    const speed = 1700 * dt;
    this.meteors = this.meteors.filter((m) => {
      const t = a.targetById(m.targetId);
      if (t) {
        m.tx = t.x;
        m.ty = t.y;
      }
      const dx = m.tx - m.x;
      const dy = m.ty - m.y;
      const len = Math.hypot(dx, dy) || 1;
      if (len > speed) {
        m.x += (dx / len) * speed;
        m.y += (dy / len) * speed;
        m.sprite.setPosition(m.x, m.y);
        m.tail.setPosition(m.x - (dx / len) * 40, m.y - (dy / len) * 40).setRotation(Math.atan2(dy, dx) - Math.PI / 2);
        return true;
      }
      m.sprite.destroy();
      m.tail.destroy();
      a.burst('boom', m.tx, m.ty);
      a.burst('boom', m.tx, m.ty);
      const r2 = s.radius * s.radius;
      const caught = a.targets.filter((o) => (o.x - m.tx) ** 2 + (o.y - m.ty) ** 2 <= r2);
      for (const o of caught) a.damage(o.id, o.id === m.targetId ? s.damage : s.damage * s.splashFraction, o.x, o.y);
      return false;
    });
  }

  destroy(): void {
    this.meteors.forEach((m) => {
      m.sprite.destroy();
      m.tail.destroy();
    });
    this.meteors = [];
  }
}
