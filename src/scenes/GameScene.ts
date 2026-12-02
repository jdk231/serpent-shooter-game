import * as Phaser from 'phaser';
import { COLORS, FONT, TUNING } from '../config';
import { HEAD_ID, type Arena, type BurstKind, type Target } from '../game/arena';
import { Beams } from '../game/fx';
import { Spores } from '../game/spores';
import { NovaLance, RicochetLaser, Singularity, SwarmDrones, type Weapon } from '../game/weapons';
import { makeBackdrop, type Backdrop } from '../gfx/backdrop';
import { getLayout } from '../layout';
import { CRIT_MULT, HULL_MAX, REROLLS_PER_SECTOR } from '../logic/balance';
import { hpBudget, levelConfig, type LevelConfig } from '../logic/levels';
import { Path, type Vec2 } from '../logic/path';
import { loadSave, writeSave } from '../logic/save';
import { buildSerpentine } from '../logic/serpentine';
import { applyOffer, arcStats, blasterStats, newBuild, rollHand, type Build, type Offer } from '../logic/upgrades';
import { Worm, type Segment } from '../logic/worm';
import { makeButton } from '../ui/button';
import { UpgradePicker } from '../ui/upgradePicker';

interface SegView {
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  color: number;
  flash: number;
  flashing: boolean;
  lastHp: number;
  x: number;
  y: number;
  hittable: boolean;
}

interface Bullet {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  vx: number;
  vy: number;
  damage: number;
  pierceLeft: number;
  hits: number[];
}

interface Capsule {
  pod: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Image;
  x: number;
  y: number;
  t: number;
}

type State = 'play' | 'pick' | 'won' | 'lost';

const ADD = Phaser.BlendModes.ADD;
const BULLET_POOL = 240;

function hsvToInt(h: number, s: number, v: number): number {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  const [r, g, b] = [
    [v, t, p],
    [q, v, p],
    [p, v, t],
    [p, q, v],
    [t, p, v],
    [v, p, q],
  ][((i % 6) + 6) % 6];
  return (Math.round(r * 255) << 16) | (Math.round(g * 255) << 8) | Math.round(b * 255);
}

/** Body colours ripple between magenta and blue along the serpent. */
function bodyColor(i: number): number {
  const t = (i % 28) / 28;
  const tri = 1 - Math.abs(2 * t - 1);
  return hsvToInt(0.87 - 0.25 * tri, 0.62, 1);
}

function formatHp(hp: number): string {
  if (hp >= 10000) return `${Math.round(hp / 1000)}k`;
  if (hp >= 1000) return `${(hp / 1000).toFixed(1)}k`;
  return String(Math.ceil(hp));
}

/** First time t∈[0,1] the moving point (x0,y0)→(x1,y1) touches the circle, or -1. */
function sweepCircle(x0: number, y0: number, x1: number, y1: number, cx: number, cy: number, r: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const fx = x0 - cx;
  const fy = y0 - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  if (a === 0) return -1;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : -1;
}

export class GameScene extends Phaser.Scene {
  private level!: LevelConfig;
  private path!: Path;
  private worm!: Worm;
  private backdrop!: Backdrop;
  private views = new Map<number, SegView>();
  private targets: Target[] = [];

  private head!: Phaser.GameObjects.Image;
  private headLabel!: Phaser.GameObjects.Text;
  private shield!: Phaser.GameObjects.Image;
  private headFlash = 0;
  private headExposedShown = false;
  private wormhole!: Phaser.GameObjects.Image;

  private ship!: Phaser.GameObjects.Image;
  private engine!: Phaser.GameObjects.Image;
  private shipVX = 0;
  private hull = HULL_MAX;
  private invuln = 0;
  private hullIcons: Phaser.GameObjects.Image[] = [];
  private bullets: Bullet[] = [];
  private fireTimer = 0;
  private gunSide = 1;

  private build!: Build;
  private arena!: Arena;
  private weapons: Weapon[] = [];
  private beams!: Beams;
  private spores!: Spores;
  private capsules: Capsule[] = [];
  private picker!: UpgradePicker;
  private pendingPicks = 0;
  private rerollsLeft = REROLLS_PER_SECTOR;
  private hand: Offer[] = [];

  private dragId: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private pendX = 0;
  private pendY = 0;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;

  private defenseLine!: Phaser.GameObjects.Rectangle;
  private defenseGlow!: Phaser.GameObjects.Image;
  private progressFill!: Phaser.GameObjects.Rectangle;
  private emitBody!: Phaser.GameObjects.Particles.ParticleEmitter;
  private emitGold!: Phaser.GameObjects.Particles.ParticleEmitter;
  private emitHit!: Phaser.GameObjects.Particles.ParticleEmitter;
  private emitVoid!: Phaser.GameObjects.Particles.ParticleEmitter;
  private emitFire!: Phaser.GameObjects.Particles.ParticleEmitter;

  private state: State = 'play';
  private readonly tmp: Vec2 = { x: 0, y: 0 };

  constructor() {
    super('game');
  }

  /** Scene instances are reused between runs, so reset all per-run state here. */
  init(data: { sector?: number }): void {
    this.level = levelConfig(data.sector ?? loadSave().sector);
    this.views = new Map();
    this.targets = [];
    this.bullets = [];
    this.capsules = [];
    this.weapons = [];
    this.hullIcons = [];
    this.build = newBuild();
    this.state = 'play';
    this.fireTimer = 0;
    this.gunSide = 1;
    this.hull = HULL_MAX;
    this.invuln = 0;
    this.pendingPicks = 0;
    this.rerollsLeft = REROLLS_PER_SECTOR;
    this.hand = [];
    this.headFlash = 0;
    this.headExposedShown = false;
    this.dragId = null;
    this.pendX = 0;
    this.pendY = 0;
    this.shipVX = 0;
  }

  create(): void {
    const L = getLayout();
    const W = L.width;
    const H = L.height;
    this.backdrop = makeBackdrop(this, W, H);

    // --- Path & track ---------------------------------------------------
    this.path = new Path(
      buildSerpentine({
        left: 70,
        right: W - 70,
        top: L.pathTop,
        bottom: L.pathBottom,
        rows: this.level.rows,
        startSide: this.level.startSide,
        endY: L.defenseY,
      }),
    );
    const track = this.add.graphics().setDepth(1);
    track.fillStyle(0x8f7bff, 0.16);
    for (let d = 0; d < this.path.length; d += 26) {
      const p = this.path.pointAt(d, this.tmp);
      track.fillCircle(p.x, p.y, 4);
    }

    // --- Defense line ---------------------------------------------------
    this.defenseGlow = this.add
      .image(W / 2, L.defenseY, 'glow')
      .setTint(COLORS.danger)
      .setScale((W / 128) * 1.3, 0.6)
      .setBlendMode(ADD)
      .setDepth(2);
    this.defenseLine = this.add.rectangle(W / 2, L.defenseY, W, 5, COLORS.danger).setDepth(3);

    // --- Serpent --------------------------------------------------------
    const hp = hpBudget(this.level, this.path.length);
    this.worm = new Worm({
      count: this.level.segments,
      segmentHp: hp.segmentHp,
      headHp: hp.headHp,
      speed: this.level.speed,
      spacing: TUNING.spacing,
      chestEvery: this.level.chestEvery,
      knockback: TUNING.knockback,
      knockbackSpeed: TUNING.knockbackSpeed,
      catchUpSpeed: TUNING.catchUpSpeed,
    });
    this.worm.segments.forEach((seg, i) => this.createView(seg, i));

    this.head = this.add.image(-300, -300, 'head').setDepth(15);
    this.shield = this.add.image(-300, -300, 'ring').setBlendMode(ADD).setDepth(16);
    this.headLabel = this.add
      .text(0, 0, '', { fontFamily: FONT, fontSize: '38px', fontStyle: 'bold', color: '#fff7a0', stroke: '#2a0636', strokeThickness: 8 })
      .setOrigin(0.5)
      .setDepth(21)
      .setVisible(false);

    const start = this.path.pointAt(0, this.tmp);
    this.wormhole = this.add.image(start.x, start.y, 'wormhole').setDepth(12).setScale(0.8);

    // --- Player ---------------------------------------------------------
    this.engine = this.add.image(0, 0, 'glow').setTint(COLORS.cyan).setBlendMode(ADD).setDepth(29);
    this.ship = this.add.image(W / 2, L.zoneBottom - 60, 'ship').setDepth(30);
    for (let i = 0; i < BULLET_POOL; i++) {
      const sprite = this.add.image(-100, -100, 'bullet').setBlendMode(ADD).setDepth(25).setVisible(false);
      this.bullets.push({ sprite, active: false, vx: 0, vy: 0, damage: 0, pierceLeft: 0, hits: [] });
    }

    // --- Particles ------------------------------------------------------
    const burst = (tint: number[], speedMax: number, scale: number) =>
      this.add
        .particles(0, 0, 'spark', {
          speed: { min: speedMax * 0.25, max: speedMax },
          lifespan: { min: 260, max: 640 },
          scale: { start: scale, end: 0 },
          alpha: { start: 1, end: 0 },
          tint,
          blendMode: 'ADD',
          emitting: false,
        })
        .setDepth(40);
    this.emitBody = burst([0xff4fd8, 0xc85cff, 0x8f6bff, 0xffffff], 520, 1.6);
    this.emitGold = burst([0xffc93c, 0xfff2b0, 0xffffff], 620, 1.9);
    this.emitHit = burst([0x9ff0ff, 0xffffff], 220, 0.8);
    this.emitVoid = burst([0x7a3cff, 0xb07bff, 0x000000], 380, 1.6);
    this.emitFire = burst([0xffa040, 0xff5a2a, 0xfff2b0], 360, 1.3);

    // --- Combat systems -------------------------------------------------
    this.beams = new Beams(this, 23);
    this.spores = new Spores(this, this.level.sporeInterval, this.level.sporeSpeed, { width: W, height: H });
    this.picker = new UpgradePicker(this);
    this.weapons = [new RicochetLaser(), new SwarmDrones(), new Singularity(), new NovaLance()];
    const scene = this;
    this.arena = {
      scene: this,
      get build() {
        return scene.build;
      },
      ship: this.ship,
      get targets() {
        return scene.targets;
      },
      beams: this.beams,
      damage: (id, amount, x, y) => this.damageTarget(id, amount, x, y),
      targetById: (id) => this.targets.find((t) => t.id === id),
      pushBack: (px) => this.worm.push(px),
      burst: (kind, x, y) => this.burst(kind, x, y),
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.weapons.forEach((w) => w.destroy());
      this.picker.hide();
    });

    // --- HUD ------------------------------------------------------------
    this.add
      .text(40, L.hudY, `SECTOR ${this.level.sector}`, { fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: '#bfe9ff' })
      .setOrigin(0, 0.5)
      .setDepth(100);
    for (let i = 0; i < HULL_MAX; i++) {
      this.hullIcons.push(this.add.image(62 + i * 56, L.hudY + 62, 'ship').setScale(0.3).setDepth(100));
    }
    const barW = 480;
    const barX = W - 40 - barW;
    this.add
      .text(barX, L.hudY - 34, 'SERPENT', { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#c9a3ff' })
      .setOrigin(0, 0.5)
      .setDepth(100);
    this.add.rectangle(barX, L.hudY + 6, barW, 22, 0x1b1f3a).setOrigin(0, 0.5).setStrokeStyle(3, 0x4a3f8a).setDepth(100);
    this.progressFill = this.add.rectangle(barX, L.hudY + 6, barW, 22, COLORS.magenta).setOrigin(0, 0.5).setDepth(101);

    this.banner(`SECTOR ${this.level.sector}`, '#e9fbff');

    // --- Input: relative drag, so your thumb never hides the ship -------
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.dragId !== null || this.state !== 'play') return;
      this.dragId = p.id;
      this.lastX = p.x;
      this.lastY = p.y;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.id !== this.dragId) return;
      this.pendX += p.x - this.lastX;
      this.pendY += p.y - this.lastY;
      this.lastX = p.x;
      this.lastY = p.y;
    });
    const release = (p: Phaser.Input.Pointer) => {
      if (p.id === this.dragId) this.dragId = null;
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
    this.cursors = this.input.keyboard?.createCursorKeys();
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs, 50) / 1000;
    this.backdrop.update(dt);
    this.wormhole.rotation -= 1.4 * dt;
    if (this.state === 'pick') return; // frozen while choosing an upgrade

    const playing = this.state === 'play';
    if (playing) {
      this.updateShip(dt);
      const drag = this.weapons.reduce((m, w) => m * (w.drag ?? 1), 1);
      this.worm.update(dt, (1 - this.build.slow) * drag);
    }
    this.layoutWorm(dt);
    if (playing) {
      this.updateFiring(dt);
      for (const w of this.weapons) w.update(dt, this.arena);
      this.updateSpores(dt);
      this.updateCapsules(dt);
    }
    this.updateBullets(dt, playing);
    this.beams.update(dt);
    this.updateEffects();
    if (this.state === 'play') this.checkEnd();
  }

  // ---------------------------------------------------------------------
  // Serpent

  private createView(seg: Segment, index: number): void {
    const chest = seg.kind === 'chest';
    const color = chest ? 0xffffff : bodyColor(index);
    const sprite = this.add
      .image(-200, -200, chest ? 'pod' : 'orb')
      .setTint(color)
      .setDepth(10 - index * 0.001)
      .setVisible(false);
    const label = this.add
      .text(0, 0, formatHp(seg.hp), {
        fontFamily: FONT,
        fontSize: '28px',
        fontStyle: 'bold',
        color: chest ? '#4a2600' : '#ffffff',
        stroke: chest ? '#fff3c4' : '#1a0630',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setVisible(false);
    this.views.set(seg.id, { sprite, label, color, flash: 0, flashing: false, lastHp: seg.hp, x: -200, y: -200, hittable: false });
  }

  /** Position sprites along the path and rebuild this frame's target list. */
  private layoutWorm(dt: number): void {
    const spacing = TUNING.spacing;
    const p = this.tmp;
    const targets: Target[] = [];
    for (const seg of this.worm.segments) {
      const v = this.views.get(seg.id)!;
      // Segments fade/grow in as they leave the wormhole.
      const emerge = Phaser.Math.Clamp((seg.d + spacing * 0.6) / (spacing * 0.9), 0, 1);
      if (emerge <= 0) {
        if (v.sprite.visible) {
          v.sprite.setVisible(false);
          v.label.setVisible(false);
        }
        v.hittable = false;
        continue;
      }
      this.path.pointAt(seg.d, p);
      v.x = p.x;
      v.y = p.y;
      v.hittable = seg.d >= 0;
      if (v.hittable) targets.push({ id: seg.id, x: p.x, y: p.y, r: TUNING.segRadius, d: seg.d });
      v.sprite.setPosition(p.x, p.y).setVisible(true).setScale(emerge).setAlpha(emerge);

      v.flash = Math.max(0, v.flash - dt);
      const flashing = v.flash > 0;
      if (flashing !== v.flashing) {
        v.flashing = flashing;
        if (flashing) v.sprite.setTintFill(0xffffff);
        else v.sprite.setTint(v.color);
      }
      if (seg.hp !== v.lastHp) {
        v.lastHp = seg.hp;
        v.label.setText(formatHp(seg.hp));
      }
      v.label.setPosition(p.x, p.y).setVisible(emerge >= 1);
    }

    if (!this.worm.dead) {
      const hp = this.path.pointAt(this.worm.headD, p);
      const appear = Phaser.Math.Clamp(this.worm.headD / 40 + 0.3, 0, 1);
      this.head.setPosition(hp.x, hp.y).setRotation(this.path.angleAt(this.worm.headD)).setAlpha(appear);
      this.headFlash = Math.max(0, this.headFlash - dt);
      if (this.headFlash > 0) this.head.setTintFill(0xffffff);
      else this.head.clearTint();

      const shielded = !this.worm.headVulnerable;
      this.shield.setVisible(shielded);
      if (shielded) {
        this.shield.setPosition(hp.x, hp.y).setAlpha(0.45 + 0.25 * Math.sin(this.time.now / 180));
      } else {
        targets.push({ id: HEAD_ID, x: hp.x, y: hp.y, r: TUNING.headRadius, d: this.worm.headD });
        if (!this.headExposedShown) {
          this.headExposedShown = true;
          this.banner('SHIELD DOWN!', '#ffd75a');
          this.emitHit.explode(30, hp.x, hp.y);
        }
        this.headLabel.setVisible(true).setPosition(hp.x, hp.y - 82).setText(formatHp(this.worm.headHp));
      }
    }
    this.targets = targets;
  }

  /** Single entry point for all damage. Rounds to whole numbers. */
  private damageTarget(id: number, amount: number, x: number, y: number): void {
    if (this.state !== 'play') return;
    const dmg = Math.max(1, Math.round(amount));
    if (id === HEAD_ID) {
      if (!this.worm.headVulnerable || this.worm.dead) return;
      const killed = this.worm.damageHead(dmg);
      this.headFlash = 0.05;
      this.emitHit.explode(2, x, y);
      if (killed) this.onHeadKilled();
      return;
    }
    const index = this.worm.segments.findIndex((s) => s.id === id);
    if (index < 0) return;
    const { segment, killed } = this.worm.damageSegment(index, dmg);
    const v = this.views.get(segment.id)!;
    v.flash = 0.05;
    this.emitHit.explode(2, x, y);
    if (!killed) return;

    if (segment.kind === 'chest') {
      this.emitGold.explode(30, v.x, v.y);
      this.spawnCapsule(v.x, v.y);
    } else {
      this.emitBody.explode(14, v.x, v.y);
    }
    v.sprite.destroy();
    v.label.destroy();
    this.views.delete(segment.id);
    this.targets = this.targets.filter((t) => t.id !== id);
  }

  private onHeadKilled(): void {
    this.emitBody.explode(80, this.head.x, this.head.y);
    this.emitGold.explode(40, this.head.x, this.head.y);
    this.cameras.main.shake(350, 0.012);
    this.head.setVisible(false);
    this.shield.setVisible(false);
    this.headLabel.setVisible(false);
    this.targets = this.targets.filter((t) => t.id !== HEAD_ID);
  }

  private burst(kind: BurstKind, x: number, y: number): void {
    if (kind === 'hit') this.emitHit.explode(3, x, y);
    else if (kind === 'crit') this.emitGold.explode(5, x, y);
    else if (kind === 'boom') this.emitFire.explode(12, x, y);
    else this.emitVoid.explode(24, x, y);
  }

  // ---------------------------------------------------------------------
  // Player & blaster

  private updateShip(dt: number): void {
    const L = getLayout();
    let dx = this.pendX * TUNING.dragSensitivity;
    let dy = this.pendY * TUNING.dragSensitivity;
    this.pendX = 0;
    this.pendY = 0;
    if (this.cursors) {
      const k = TUNING.keyboardSpeed * dt;
      if (this.cursors.left.isDown) dx -= k;
      if (this.cursors.right.isDown) dx += k;
      if (this.cursors.up.isDown) dy -= k;
      if (this.cursors.down.isDown) dy += k;
    }
    const nx = Phaser.Math.Clamp(this.ship.x + dx, TUNING.shipMarginX, L.width - TUNING.shipMarginX);
    const ny = Phaser.Math.Clamp(this.ship.y + dy, L.zoneTop, L.zoneBottom);
    const vx = dt > 0 ? (nx - this.ship.x) / dt : 0;
    this.shipVX += (vx - this.shipVX) * 0.25;
    this.ship.setPosition(nx, ny).setRotation(Phaser.Math.Clamp(this.shipVX * 0.00025, -0.35, 0.35));
  }

  private updateFiring(dt: number): void {
    const s = blasterStats(this.build);
    this.fireTimer -= dt;
    while (this.fireTimer <= 0) {
      this.fireTimer += s.interval;
      this.fireVolley(s.shots, s.damage, s.pierce);
    }
  }

  private fireVolley(shots: number, damage: number, pierce: number): void {
    const spread = shots === 1 ? 0 : Math.min(0.09 * (shots - 1), 0.55);
    for (let k = 0; k < shots; k++) {
      const b = this.bullets.find((x) => !x.active);
      if (!b) return;
      const angle = shots === 1 ? 0 : -spread / 2 + (spread * k) / (shots - 1);
      const ox = shots === 1 ? this.gunSide * TUNING.gunOffset : (k - (shots - 1) / 2) * 12;
      b.active = true;
      b.damage = damage;
      b.pierceLeft = pierce;
      b.hits.length = 0;
      b.vx = Math.sin(angle) * TUNING.bulletSpeed;
      b.vy = -Math.cos(angle) * TUNING.bulletSpeed;
      b.sprite.setPosition(this.ship.x + ox, this.ship.y - 50).setRotation(angle).setVisible(true);
    }
    if (shots === 1) this.gunSide = -this.gunSide;
  }

  private updateBullets(dt: number, collide: boolean): void {
    const W = getLayout().width;
    const crit = this.build.critChance;
    for (const b of this.bullets) {
      if (!b.active) continue;
      const s = b.sprite;
      let x0 = s.x;
      let y0 = s.y;
      const x1 = x0 + b.vx * dt;
      const y1 = y0 + b.vy * dt;
      s.setPosition(x1, y1);
      if (y1 < -60 || x1 < -60 || x1 > W + 60) {
        this.killBullet(b);
        continue;
      }
      if (!collide) continue;

      // Swept hits along this frame's movement, nearest first; piercing
      // bullets keep going until they run out of pierce.
      while (b.active) {
        let best: Target | undefined;
        let bestT = 2;
        for (const t of this.targets) {
          if (b.hits.includes(t.id)) continue;
          const ht = sweepCircle(x0, y0, x1, y1, t.x, t.y, t.r + 8);
          if (ht >= 0 && ht < bestT) {
            bestT = ht;
            best = t;
          }
        }
        if (!best) break;
        const hx = x0 + (x1 - x0) * bestT;
        const hy = y0 + (y1 - y0) * bestT;
        b.hits.push(best.id);
        const isCrit = crit > 0 && Math.random() < crit;
        if (isCrit) this.burst('crit', hx, hy);
        const bodyIndex = best.id === HEAD_ID ? -1 : this.worm.segments.findIndex((seg) => seg.id === best!.id);
        this.damageTarget(best.id, b.damage * (isCrit ? CRIT_MULT : 1), hx, hy);
        if (bodyIndex >= 0) this.tryArc(bodyIndex, hx, hy);
        if (b.pierceLeft > 0) {
          b.pierceLeft--;
          x0 = hx;
          y0 = hy;
        } else {
          this.killBullet(b);
        }
      }
    }
  }

  /** Arc Coil: chance for a blaster hit to chain lightning along the body. */
  private tryArc(index: number, x: number, y: number): void {
    const s = arcStats(this.build);
    if (!s || Math.random() >= s.chance) return;
    const segs = this.worm.segments;
    const chain: Target[] = [];
    // Walk outward from the hit segment: i+1, i-1, i+2, i-2, …
    for (let step = 1; chain.length < s.jumps && step < segs.length; step++) {
      for (const j of [index + step, index - step]) {
        if (chain.length >= s.jumps) break;
        const seg = segs[j];
        if (!seg) continue;
        const v = this.views.get(seg.id);
        if (v?.hittable) chain.push({ id: seg.id, x: v.x, y: v.y, r: TUNING.segRadius, d: seg.d });
      }
    }
    let px = x;
    let py = y;
    for (const t of chain) {
      this.beams.lightning(px, py, t.x, t.y, 0xffe066, 4, 0.18);
      px = t.x;
      py = t.y;
    }
    for (const t of chain) this.damageTarget(t.id, s.damage, t.x, t.y);
  }

  private killBullet(b: Bullet): void {
    b.active = false;
    b.sprite.setVisible(false);
  }

  // ---------------------------------------------------------------------
  // Spores (the serpent shoots back)

  private updateSpores(dt: number): void {
    this.invuln = Math.max(0, this.invuln - dt);
    const origins: { x: number; y: number }[] = this.targets.slice();
    if (!this.worm.dead && !this.worm.headVulnerable) origins.push({ x: this.head.x, y: this.head.y });
    const hit = this.spores.update(dt, origins, this.ship, this.invuln > 0 ? 0 : TUNING.shipHitRadius);
    if (!hit) return;

    this.hull--;
    this.invuln = TUNING.invulnTime;
    this.emitFire.explode(20, this.ship.x, this.ship.y);
    this.cameras.main.shake(200, 0.008);
    this.cameras.main.flash(120, 255, 60, 90);
    const icon = this.hullIcons[this.hull];
    if (icon) icon.setTint(0x333344).setAlpha(0.5);
    if (this.hull <= 0) this.finish(false, 'destroyed');
  }

  // ---------------------------------------------------------------------
  // Cargo capsules → upgrade picks

  private spawnCapsule(x: number, y: number): void {
    const pod = this.add.image(x, y, 'pod').setScale(0.8).setDepth(33);
    const ring = this.add.image(x, y, 'ring').setTint(COLORS.gold).setScale(0.75).setBlendMode(ADD).setDepth(32);
    this.capsules.push({ pod, ring, x, y, t: 0 });
  }

  private updateCapsules(dt: number): void {
    const H = getLayout().height;
    const r2 = TUNING.capsulePickupRadius ** 2;
    this.capsules = this.capsules.filter((c) => {
      c.t += dt;
      c.y += TUNING.capsuleSpeed * dt;
      const x = c.x + Math.sin(c.t * 3) * 30;
      c.pod.setPosition(x, c.y).setRotation(Math.sin(c.t * 2) * 0.3);
      c.ring.setPosition(x, c.y).setAlpha(0.6 + 0.4 * Math.sin(c.t * 10));
      const collected = (x - this.ship.x) ** 2 + (c.y - this.ship.y) ** 2 <= r2;
      const lost = c.y > H + 60;
      if (!collected && !lost) return true;
      c.pod.destroy();
      c.ring.destroy();
      if (collected) {
        this.emitGold.explode(24, x, c.y);
        this.pendingPicks++;
      } else {
        this.toast('CARGO LOST', '#ff9aa8');
      }
      return false;
    });
    if (this.pendingPicks > 0 && this.state === 'play') this.openPicker();
  }

  private openPicker(): void {
    this.pendingPicks--;
    this.state = 'pick';
    this.dragId = null;
    this.hand = rollHand(this.build);
    this.showHand(true);
  }

  private showHand(animate: boolean): void {
    this.picker.show(
      this.hand,
      this.build,
      this.rerollsLeft,
      {
        onPick: (offer) => this.choose(offer),
        onReroll: () => {
          if (this.rerollsLeft <= 0) return;
          this.rerollsLeft--;
          this.hand = rollHand(this.build);
          this.showHand(false);
        },
      },
      animate,
    );
  }

  private choose(offer: Offer): void {
    const wasLocked = offer.def.weapon ? this.build.weapons[offer.def.weapon] === 0 : false;
    applyOffer(this.build, offer);
    if (this.build.pendingKnockback > 0) {
      this.worm.push(this.build.pendingKnockback);
      this.build.pendingKnockback = 0;
    }
    this.picker.hide();
    this.pendX = 0;
    this.pendY = 0;
    this.state = 'play';
    this.toast(wasLocked ? `NEW WEAPON: ${offer.def.name}` : offer.def.name, '#ffd75a');
  }

  // ---------------------------------------------------------------------
  // Effects, HUD, end of level

  private updateEffects(): void {
    const t = this.time.now / 1000;

    this.engine
      .setPosition(this.ship.x - Math.sin(this.ship.rotation) * 66, this.ship.y + Math.cos(this.ship.rotation) * 66)
      .setScale(0.32 + Math.random() * 0.06, 0.55 + Math.random() * 0.25)
      .setRotation(this.ship.rotation)
      .setAlpha(this.state === 'lost' ? 0.3 : 0.9);
    // Blink while invulnerable after a hit.
    this.ship.setAlpha(this.invuln > 0 && Math.floor(this.invuln * 12) % 2 === 0 ? 0.35 : 1);

    const danger = this.worm.dead ? 0 : Phaser.Math.Clamp((this.worm.headD / this.path.length - 0.6) / 0.4, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(t * (3 + danger * 9));
    this.defenseLine.setAlpha(0.35 + 0.4 * danger + 0.25 * pulse * (0.3 + danger));
    this.defenseGlow.setAlpha(0.12 + 0.55 * danger * pulse);

    this.progressFill.scaleX = this.worm.remainingFraction;
  }

  private banner(text: string, color: string): void {
    const L = getLayout();
    const label = this.add
      .text(L.width / 2, L.height * 0.45, text, { fontFamily: FONT, fontSize: '96px', fontStyle: 'bold', color })
      .setOrigin(0.5)
      .setDepth(150)
      .setScale(0.6)
      .setAlpha(0);
    label.setShadow(0, 0, '#000000', 18, false, true);
    this.tweens.add({ targets: label, scale: 1, alpha: 1, duration: 220, ease: 'Back.Out' });
    this.tweens.add({ targets: label, alpha: 0, delay: 1000, duration: 450, onComplete: () => label.destroy() });
  }

  /** Small message just above the ship zone. */
  private toast(text: string, color: string): void {
    const L = getLayout();
    const label = this.add
      .text(L.width / 2, L.defenseY + 40, text, { fontFamily: FONT, fontSize: '44px', fontStyle: 'bold', color })
      .setOrigin(0.5)
      .setDepth(150);
    label.setShadow(0, 0, '#000000', 14, false, true);
    this.tweens.add({ targets: label, y: label.y - 60, alpha: 0, delay: 700, duration: 600, onComplete: () => label.destroy() });
  }

  private checkEnd(): void {
    if (this.worm.dead) this.finish(true);
    else if (this.worm.headD >= this.path.length) this.finish(false, 'breach');
  }

  private finish(win: boolean, reason: 'breach' | 'destroyed' = 'breach'): void {
    this.state = win ? 'won' : 'lost';
    this.spores.clear();
    if (win) {
      const save = loadSave();
      const next = this.level.sector + 1;
      writeSave({ sector: Math.max(save.sector, next), bestSector: Math.max(save.bestSector, next) });
    } else {
      this.cameras.main.shake(450, 0.014);
      this.cameras.main.flash(300, 255, 40, 80);
      if (reason === 'destroyed') {
        this.emitFire.explode(60, this.ship.x, this.ship.y);
        this.ship.setVisible(false);
        this.engine.setVisible(false);
      }
    }
    this.time.delayedCall(win ? 1100 : 700, () => this.showResult(win, reason));
  }

  private showResult(win: boolean, reason: 'breach' | 'destroyed'): void {
    const L = getLayout();
    const W = L.width;
    const H = L.height;
    // Full-screen blocker so taps don't fall through to the game.
    this.add.rectangle(0, 0, W, H, 0x02030a, 0.75).setOrigin(0).setDepth(200).setInteractive();
    const title = win ? 'SECTOR CLEARED' : reason === 'destroyed' ? 'SHIP DESTROYED' : 'HULL BREACHED';
    const sub = win
      ? 'The serpent is destroyed.'
      : reason === 'destroyed'
        ? 'Spores tore through your hull.'
        : 'The serpent reached the defense line.';
    this.add
      .text(W / 2, H * 0.36, title, { fontFamily: FONT, fontSize: '96px', fontStyle: 'bold', color: win ? '#7ff3ff' : '#ff5577' })
      .setOrigin(0.5)
      .setDepth(201);
    this.add
      .text(W / 2, H * 0.36 + 100, sub, { fontFamily: FONT, fontSize: '38px', color: '#aab4e8' })
      .setOrigin(0.5)
      .setDepth(201);

    const sector = this.level.sector;
    makeButton(
      this,
      W / 2,
      H * 0.52,
      win ? `SECTOR ${sector + 1}  ▶` : 'RETRY',
      () => this.scene.restart({ sector: win ? sector + 1 : sector }),
      { depth: 202, color: win ? COLORS.cyan : COLORS.danger },
    );
    makeButton(this, W / 2, H * 0.52 + 170, 'MENU', () => this.scene.start('menu'), {
      depth: 202,
      color: 0x8a93c9,
      height: 100,
      fontSize: 40,
    });
  }
}
