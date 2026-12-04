import * as Phaser from 'phaser';
import { COLORS, FONT, TUNING } from '../config';
import { HEAD_ID, type Arena, type BurstKind, type Target } from '../game/arena';
import { Beams } from '../game/fx';
import { Spores } from '../game/spores';
import {
  FlakMortar,
  NovaLance,
  RailDriver,
  RicochetLaser,
  Singularity,
  Starfall,
  SwarmDrones,
  WingCannons,
  type Weapon,
} from '../game/weapons';
import { makeBackdrop, type Backdrop } from '../gfx/backdrop';
import { getLayout } from '../layout';
import { CRIT_MULT, HULL_MAX, REROLLS_PER_SECTOR } from '../logic/balance';
import { DIFFICULTIES } from '../logic/difficulty';
import { sectorReward, type Reward } from '../logic/economy';
import { hpBudget, levelConfig, levelSpeed, SECTOR_COUNT, SPORES_FROM, type LevelConfig } from '../logic/levels';
import { Path, type Vec2 } from '../logic/path';
import {
  anyUpgradeReady,
  applyReward,
  loadSave,
  nextSector,
  permLevels,
  recordClear,
  totalStars,
  unlockedWeapons,
  writeSave,
} from '../logic/save';
import { blurbText } from '../logic/serpents';
import { getSettings, updateSettings } from '../logic/settings';
import { buildShape, SHAPE_NAMES } from '../logic/shapes';
import { Temper, TWIST_INFO, type TemperEvent } from '../logic/twists';
import { FAR_LINE, STAR_GOALS, starGoals, type RunResult } from '../logic/stars';
import {
  PIERCE_FALLOFF,
  applyOffer,
  arcStats,
  blasterStats,
  buildSummary,
  newBuild,
  rollHand,
  type Build,
  type Offer,
} from '../logic/upgrades';
import { Worm, type Segment } from '../logic/worm';
import { makeButton } from '../ui/button';
import { confirmDialog, openSettings, overlay } from '../ui/overlays';
import { UpgradePicker } from '../ui/upgradePicker';
import { GOLD, GREY_STAR, rewardGrid, rewardGridHeight } from '../ui/widgets';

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

type State = 'play' | 'pick' | 'paused' | 'won' | 'lost';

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

/** Body colours ripple through the serpent type's hue range along its length. */
function bodyColor(i: number, hues: readonly [number, number], saturation: number): number {
  const t = (i % 28) / 28;
  const tri = 1 - Math.abs(2 * t - 1);
  const h = hues[0] + (hues[1] - hues[0]) * tri;
  return hsvToInt(((h % 1) + 1) % 1, saturation, 1);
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
  /** Surges and rage for this run. */
  private temper!: Temper;
  private temperEvents: TemperEvent[] = [];
  private surgeToasted = false;
  private rageGlow!: Phaser.GameObjects.Image;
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
  /** Furthest the head has been along its route (0–1), for the third star. */
  private maxProgress = 0;
  private pauseMenu: Phaser.GameObjects.Container | null = null;
  /** Counting down 3-2-1 after unpausing. */
  private resuming = false;
  private hint: Phaser.GameObjects.Container | null = null;
  private hintDrag = 0;
  private readonly tmp: Vec2 = { x: 0, y: 0 };

  constructor() {
    super('game');
  }

  /** Scene instances are reused between runs, so reset all per-run state here. */
  init(data: { sector?: number }): void {
    const save = loadSave();
    this.level = levelConfig(data.sector ?? nextSector(save), getSettings().difficulty);
    this.temper = new Temper(this.level.twists);
    this.temperEvents = [];
    this.surgeToasted = false;
    this.views = new Map();
    this.targets = [];
    this.bullets = [];
    this.capsules = [];
    this.weapons = [];
    this.hullIcons = [];
    this.build = newBuild(permLevels(save));
    this.maxProgress = 0;
    this.pauseMenu = null;
    this.resuming = false;
    this.hint = null;
    this.hintDrag = 0;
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
      buildShape(this.level.shape, {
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
    // Gold marker: stop the head before it gets here for the third star.
    const mark = this.path.pointAt(this.path.length * FAR_LINE, this.tmp);
    const markGlow = this.add.image(mark.x, mark.y, 'glow').setTint(GOLD).setScale(1.1).setAlpha(0.5).setBlendMode(ADD).setDepth(1);
    this.add.image(mark.x, mark.y, 'star').setTint(GOLD).setScale(0.42).setDepth(2).setAlpha(0.9);
    this.tweens.add({ targets: markGlow, alpha: 0.15, duration: 900, yoyo: true, repeat: -1 });

    // --- Defense line ---------------------------------------------------
    this.defenseGlow = this.add
      .image(W / 2, L.defenseY, 'glow')
      .setTint(COLORS.danger)
      .setScale((W / 128) * 1.3, 0.6)
      .setBlendMode(ADD)
      .setDepth(2);
    this.defenseLine = this.add.rectangle(W / 2, L.defenseY, W, 5, COLORS.danger).setDepth(3);

    // --- Serpent --------------------------------------------------------
    const hp = hpBudget(this.level);
    this.worm = new Worm({
      count: this.level.segments,
      segmentHp: hp.segmentHp,
      headHp: hp.headHp,
      speed: levelSpeed(this.level, this.path.length),
      spacing: TUNING.spacing,
      chestEvery: this.level.chestEvery,
      armorEvery: this.level.serpent.armorEvery,
      armorFactor: this.level.serpent.armorFactor,
      knockback: TUNING.knockback,
      knockbackSpeed: TUNING.knockbackSpeed,
      catchUpSpeed: TUNING.catchUpSpeed,
    });
    this.worm.segments.forEach((seg, i) => this.createView(seg, i));

    const headScale = this.level.serpent.headScale;
    this.head = this.add.image(-300, -300, 'head').setDepth(15).setScale(headScale);
    this.rageGlow = this.add.image(-300, -300, 'glow').setBlendMode(ADD).setDepth(14).setAlpha(0);
    this.shield = this.add.image(-300, -300, 'ring').setBlendMode(ADD).setDepth(16).setScale(headScale);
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
    const { hues, saturation } = this.level.serpent;
    this.emitBody = burst([0, 7, 14].map((i) => bodyColor(i, hues, saturation)).concat(0xffffff), 520, 1.6);
    this.emitGold = burst([0xffc93c, 0xfff2b0, 0xffffff], 620, 1.9);
    this.emitHit = burst([0x9ff0ff, 0xffffff], 220, 0.8);
    this.emitVoid = burst([0x7a3cff, 0xb07bff, 0x000000], 380, 1.6);
    this.emitFire = burst([0xffa040, 0xff5a2a, 0xfff2b0], 360, 1.3);

    // --- Combat systems -------------------------------------------------
    this.beams = new Beams(this, 23);
    this.spores = new Spores(
      this,
      this.level.sporeInterval,
      this.level.sporeSpeed,
      { width: W, height: H },
      this.level.serpent.sporeVolley,
    );
    this.picker = new UpgradePicker(this);
    this.weapons = [
      new WingCannons(),
      new RicochetLaser(),
      new SwarmDrones(),
      new FlakMortar(),
      new Singularity(),
      new NovaLance(),
      new RailDriver(),
      new Starfall(),
    ];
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
    // Leaving the app (home button, notification, lock) pauses the run.
    const autoPause = () => this.pause();
    this.game.events.on(Phaser.Core.Events.HIDDEN, autoPause);
    this.game.events.on(Phaser.Core.Events.BLUR, autoPause);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.HIDDEN, autoPause);
      this.game.events.off(Phaser.Core.Events.BLUR, autoPause);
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
    // Pause button, top-right; the serpent bar sits to its left.
    const pauseX = W - 86;
    const pauseBtn = makeButton(this, pauseX, L.hudY + 4, '', () => this.pause(), {
      width: 110,
      height: 100,
      color: 0x8a93c9,
      depth: 100,
    });
    for (const dx of [-13, 13]) pauseBtn.add(this.add.rectangle(dx, 0, 14, 44, 0xffffff));
    const barW = 420;
    const barX = pauseX - 55 - 30 - barW;
    this.add
      .text(barX, L.hudY - 34, 'SERPENT', { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#c9a3ff' })
      .setOrigin(0, 0.5)
      .setDepth(100);
    this.add.rectangle(barX, L.hudY + 6, barW, 22, 0x1b1f3a).setOrigin(0, 0.5).setStrokeStyle(3, 0x4a3f8a).setDepth(100);
    this.progressFill = this.add.rectangle(barX, L.hudY + 6, barW, 22, COLORS.magenta).setOrigin(0, 0.5).setDepth(101);

    const serpent = this.level.serpent;
    this.add
      .text(40, L.hudY + 118, `${serpent.name} · ${DIFFICULTIES[this.level.difficulty].label}`, {
        fontFamily: FONT,
        fontSize: '28px',
        fontStyle: 'bold',
        color: serpent.boss ? '#ff7a8f' : '#8a93c9',
      })
      .setOrigin(0, 0.5)
      .setDepth(100);
    let introAt = 0;
    if (serpent.boss) {
      this.banner(this.level.sector === SECTOR_COUNT ? '⚠ FINAL SECTOR ⚠' : '⚠ WARNING ⚠', '#ff5577');
      this.time.delayedCall(1300, () => this.banner(serpent.name.toUpperCase(), '#ff7a8f', blurbText(serpent)));
      introAt = 3000;
    } else {
      this.banner(`SECTOR ${this.level.sector}`, '#e9fbff', `${serpent.name} · ${SHAPE_NAMES[this.level.shape]}`);
      introAt = 1700;
    }
    const notes: [string, string, string][] = this.level.twists.map((t) => [TWIST_INFO[t].name, TWIST_INFO[t].color, TWIST_INFO[t].blurb]);
    if (this.level.sector === SPORES_FROM) notes.unshift(['IT FIRES BACK!', '#c8ff8a', 'From now on serpents spit spores. Dodge them!']);
    notes.forEach(([title, color, sub], i) => this.time.delayedCall(introAt + i * 1800, () => this.banner(title, color, sub)));

    // --- Input: relative drag, so your thumb never hides the ship -------
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      // Touches during the resume countdown count, so you can be ready to fly.
      if (this.dragId !== null || (this.state !== 'play' && !this.resuming)) return;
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
    this.input.keyboard?.on('keydown-ESC', () => (this.state === 'paused' && !this.resuming ? this.resume() : this.pause()));
    this.input.keyboard?.on('keydown-P', () => (this.state === 'paused' && !this.resuming ? this.resume() : this.pause()));

    if (this.level.sector === 1 && !getSettings().tutorialDone) this.showHint();
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs, 50) / 1000;
    this.backdrop.update(dt);
    this.showHp = getSettings().hpNumbers;
    this.wormhole.rotation -= 1.4 * dt;
    if (this.state === 'pick' || this.state === 'paused') return; // frozen while choosing or paused

    const playing = this.state === 'play';
    if (playing) {
      this.updateShip(dt);
      const drag = this.weapons.reduce((m, w) => m * (w.drag ?? 1), 1);
      this.temperEvents.length = 0;
      const temper = this.temper.update(dt, this.worm.remainingFraction, this.temperEvents);
      for (const e of this.temperEvents) this.onTemper(e);
      this.worm.update(dt, (1 - this.build.slow) * drag * temper);
      this.maxProgress = Math.max(this.maxProgress, this.worm.headD / this.path.length);
    }
    this.layoutWorm(dt);
    if (playing) {
      this.updateFiring(dt);
      for (const w of this.weapons) w.update(dt, this.arena);
      if (this.level.spores) this.updateSpores(dt);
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
    const plain = chest || seg.kind === 'armor';
    const { hues, saturation } = this.level.serpent;
    const color = plain ? 0xffffff : bodyColor(index, hues, saturation);
    const sprite = this.add
      .image(-200, -200, chest ? 'pod' : seg.kind === 'armor' ? 'plate' : 'orb')
      .setTint(color)
      .setDepth(10 - index * 0.001)
      .setVisible(false);
    const label = this.add
      .text(0, 0, formatHp(seg.hp), {
        fontFamily: FONT,
        fontSize: '28px',
        fontStyle: 'bold',
        color: chest ? '#4a2600' : seg.kind === 'armor' ? '#1a1f3a' : '#ffffff',
        stroke: chest ? '#fff3c4' : seg.kind === 'armor' ? '#e8eeff' : '#1a0630',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(20)
      .setVisible(false);
    this.views.set(seg.id, { sprite, label, color, flash: 0, flashing: false, lastHp: seg.hp, x: -200, y: -200, hittable: false });
  }

  private showHp = true;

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
      v.label.setPosition(p.x, p.y).setVisible(emerge >= 1 && this.showHp);
    }

    if (!this.worm.dead) {
      const hp = this.path.pointAt(this.worm.headD, p);
      const appear = Phaser.Math.Clamp(this.worm.headD / 40 + 0.3, 0, 1);
      this.head.setPosition(hp.x, hp.y).setRotation(this.path.angleAt(this.worm.headD)).setAlpha(appear);
      this.headFlash = Math.max(0, this.headFlash - dt);
      if (this.headFlash > 0) this.head.setTintFill(0xffffff);
      else this.head.setTint(this.temper.rage > 0 ? 0xff5a5a : this.level.serpent.headTint);
      this.updateRageGlow(hp.x, hp.y);

      const shielded = !this.worm.headVulnerable;
      this.shield.setVisible(shielded);
      if (shielded) {
        this.shield.setPosition(hp.x, hp.y).setAlpha(0.45 + 0.25 * Math.sin(this.time.now / 180));
      } else {
        targets.push({ id: HEAD_ID, x: hp.x, y: hp.y, r: TUNING.headRadius * this.level.serpent.headScale, d: this.worm.headD });
        if (!this.headExposedShown) {
          this.headExposedShown = true;
          this.banner('SHIELD DOWN!', '#ffd75a');
          this.emitHit.explode(30, hp.x, hp.y);
        }
        this.headLabel
          .setVisible(true)
          .setPosition(hp.x, hp.y - 82 * this.level.serpent.headScale)
          .setText(formatHp(this.worm.headHp));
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
    } else if (segment.kind === 'armor') {
      this.emitHit.explode(18, v.x, v.y);
      this.emitBody.explode(8, v.x, v.y);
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
    this.shake(350, 0.012);
    this.head.setVisible(false);
    this.shield.setVisible(false);
    this.headLabel.setVisible(false);
    this.rageGlow.setVisible(false);
    this.targets = this.targets.filter((t) => t.id !== HEAD_ID);
  }

  private onTemper(e: TemperEvent): void {
    if (e === 'surge') {
      if (!this.surgeToasted) this.toast('SURGE!', '#ffb347');
      this.surgeToasted = true;
      this.shake(250, 0.005);
    } else if (e === 'rage1') {
      this.banner('ENRAGED!', '#ff5577', 'It’s moving faster');
      this.shake(300, 0.008);
      this.emitFire.explode(30, this.head.x, this.head.y);
    } else if (e === 'rage2') {
      this.banner('FRENZY!', '#ff3355', 'Finish it!');
      this.shake(350, 0.01);
      this.emitFire.explode(40, this.head.x, this.head.y);
    }
  }

  /** Orange glow building before a surge, bright while surging, red pulse while enraged. */
  private updateRageGlow(x: number, y: number): void {
    const t = this.time.now / 1000;
    const scale = this.level.serpent.headScale;
    const warn = this.temper.warning;
    if (this.temper.surging) {
      this.rageGlow.setTint(0xffb347).setAlpha(0.9).setScale(2.6 * scale);
    } else if (warn > 0) {
      this.rageGlow.setTint(0xffb347).setAlpha(warn * (0.5 + 0.5 * Math.sin(t * 30))).setScale((1.4 + warn) * scale);
    } else if (this.temper.rage > 0) {
      const k = this.temper.rage;
      this.rageGlow.setTint(0xff3355).setAlpha(0.35 + 0.25 * k * (0.5 + 0.5 * Math.sin(t * (6 + 4 * k)))).setScale((1.8 + 0.4 * k) * scale);
    } else {
      this.rageGlow.setAlpha(0);
      return;
    }
    this.rageGlow.setPosition(x, y);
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
    const sens = getSettings().dragSensitivity;
    let dx = this.pendX * sens;
    let dy = this.pendY * sens;
    if (this.hint) {
      this.hintDrag += Math.abs(this.pendX) + Math.abs(this.pendY);
      if (this.hintDrag > 160) this.dismissHint();
    }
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
        const hitDamage = b.damage * (isCrit ? CRIT_MULT : 1);
        this.damageTarget(best.id, hitDamage, hx, hy);
        if (bodyIndex >= 0) this.tryArc(bodyIndex, hx, hy, hitDamage);
        if (b.pierceLeft > 0) {
          b.pierceLeft--;
          b.damage *= PIERCE_FALLOFF;
          x0 = hx;
          y0 = hy;
        } else {
          this.killBullet(b);
        }
      }
    }
  }

  /** Arc Coil: chance for a blaster hit to chain lightning along the body. */
  private tryArc(index: number, x: number, y: number, hitDamage: number): void {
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
    for (const t of chain) this.damageTarget(t.id, hitDamage * s.fraction, t.x, t.y);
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
    this.shake(200, 0.008);
    this.flash(120, 255, 60, 90);
    const icon = this.hullIcons[this.hull];
    if (icon) icon.setTint(0x333344).setAlpha(0.5);
    if (this.hull === 1) {
      // Last hull point: make it obvious.
      const last = this.hullIcons[0];
      last.setTint(0xff5577);
      this.tweens.add({ targets: last, scale: 0.4, duration: 300, yoyo: true, repeat: -1 });
      this.toast('HULL CRITICAL', '#ff5577');
    }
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

  private banner(text: string, color: string, sub?: string): void {
    const L = getLayout();
    const parts: Phaser.GameObjects.Text[] = [
      this.add
        .text(0, 0, text, { fontFamily: FONT, fontSize: '96px', fontStyle: 'bold', color })
        .setOrigin(0.5)
        .setShadow(0, 0, '#000000', 18, false, true),
    ];
    if (sub) {
      parts.push(
        this.add
          .text(0, 86, sub, { fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: '#c6cff5', align: 'center', wordWrap: { width: 900 } })
          .setOrigin(0.5, 0)
          .setShadow(0, 0, '#000000', 14, false, true),
      );
    }
    const label = this.add.container(L.width / 2, L.height * 0.42, parts).setDepth(150).setScale(0.6).setAlpha(0);
    this.tweens.add({ targets: label, scale: 1, alpha: 1, duration: 220, ease: 'Back.Out' });
    this.tweens.add({ targets: label, alpha: 0, delay: sub ? 1500 : 1000, duration: 450, onComplete: () => label.destroy() });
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

    // Score the run and pay out, saving straight away.
    const run: RunResult = {
      win,
      hits: HULL_MAX - this.hull,
      maxProgress: this.maxProgress,
      destroyed: 1 - this.worm.remainingFraction,
    };
    const goals = starGoals(run);
    const stars = goals.filter(Boolean).length;
    const save = loadSave();
    const sector = this.level.sector;
    const firstClear = win && (save.stars[sector] ?? 0) === 0;
    const newStars = win ? recordClear(save, sector, stars) : 0;
    const reward = sectorReward({
      sector,
      win,
      stars,
      newStars,
      firstClear,
      boss: this.level.serpent.boss,
      destroyed: run.destroyed,
      unlocked: unlockedWeapons(save),
      coinMult: DIFFICULTIES[this.level.difficulty].coinMult,
    });
    applyReward(save, reward);
    writeSave(save);

    if (!win) {
      this.shake(450, 0.014);
      this.flash(300, 255, 40, 80);
      if (reason === 'destroyed') {
        this.emitFire.explode(60, this.ship.x, this.ship.y);
        this.ship.setVisible(false);
        this.engine.setVisible(false);
      }
    }
    this.time.delayedCall(win ? 1100 : 700, () => this.showResult(win, reason, run, goals, reward));
  }

  private showResult(win: boolean, reason: 'breach' | 'destroyed', run: RunResult, goals: boolean[], reward: Reward): void {
    const L = getLayout();
    const W = L.width;
    const H = L.height;
    const D = 200;
    // Full-screen blocker so taps don't fall through to the game.
    this.add.rectangle(0, 0, W, H, 0x02030a, 0.82).setOrigin(0).setDepth(D).setInteractive();
    const final = win && this.level.sector === SECTOR_COUNT;
    const title = final ? 'SERPENTS DEFEATED' : win ? 'SECTOR CLEARED' : reason === 'destroyed' ? 'SHIP DESTROYED' : 'HULL BREACHED';
    let y = Math.max(L.safeTop + 140, H * 0.12);
    this.add
      .text(W / 2, y, title, { fontFamily: FONT, fontSize: '92px', fontStyle: 'bold', color: win ? '#7ff3ff' : '#ff5577' })
      .setOrigin(0.5)
      .setDepth(D + 1)
      .setShadow(0, 0, '#000000', 18, false, true);
    y += 150;

    if (win) {
      // Stars pop in one at a time, then the goal checklist.
      goals.forEach((met, i) => {
        const star = this.add
          .image(W / 2 + (i - 1) * 170, y + (i === 1 ? -20 : 0), 'star')
          .setTint(met ? GOLD : GREY_STAR)
          .setScale(0)
          .setDepth(D + 2);
        this.tweens.add({ targets: star, scale: i === 1 ? 1.5 : 1.25, delay: 250 + i * 280, duration: 320, ease: 'Back.Out' });
        if (met) {
          this.time.delayedCall(250 + i * 280 + 160, () => this.emitGold.explode(16, star.x, star.y));
        }
      });
      y += 120;
      STAR_GOALS.forEach((g, i) => {
        this.add
          .text(W / 2 - 330, y + i * 50, `${goals[i] ? '✓' : '✗'}  ${g.label}`, {
            fontFamily: FONT,
            fontSize: '32px',
            color: goals[i] ? '#ffd75a' : '#6b7299',
          })
          .setOrigin(0, 0.5)
          .setDepth(D + 1);
      });
      y += 3 * 50 + 30;
      if (final) {
        this.add
          .text(W / 2, y, `All ${SECTOR_COUNT} sectors cleared!  ★ ${totalStars(loadSave())} / ${SECTOR_COUNT * 3}\nReplay sectors for 3 stars, or try a harder difficulty.`, {
            fontFamily: FONT,
            fontSize: '30px',
            color: '#ffd75a',
            align: 'center',
            lineSpacing: 10,
          })
          .setOrigin(0.5, 0)
          .setDepth(D + 1);
        y += 110;
      }
    } else {
      const sub = reason === 'destroyed' ? 'Spores tore through your hull.' : 'The serpent reached the defense line.';
      this.add
        .text(W / 2, y - 40, `${sub}
Serpent destroyed: ${Math.round(run.destroyed * 100)}%`, {
          fontFamily: FONT,
          fontSize: '36px',
          color: '#aab4e8',
          align: 'center',
          lineSpacing: 12,
        })
        .setOrigin(0.5, 0)
        .setDepth(D + 1);
      y += 110;
    }

    this.add
      .text(W / 2, y, 'REWARDS', { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: '#8a93c9' })
      .setOrigin(0.5)
      .setDepth(D + 1);
    y += 40;
    rewardGrid(this, W / 2, y, reward, D + 2, win ? 1200 : 300);
    y += rewardGridHeight(reward);
    if (anyUpgradeReady(loadSave())) {
      const tip = this.add
        .text(W / 2, y + 50, '▲ Weapon upgrade ready in the Hangar!', {
          fontFamily: FONT,
          fontSize: '32px',
          fontStyle: 'bold',
          color: '#3ddc84',
        })
        .setOrigin(0.5)
        .setDepth(D + 2)
        .setAlpha(0);
      this.tweens.add({ targets: tip, alpha: 1, delay: win ? 2000 : 800, duration: 400 });
      y += 70;
    }

    // Buttons, kept clear of the home bar.
    const rowY = Math.max(y + 290, Math.min(H - L.safeBottom - 110, y + 400));
    const mainY = rowY - 160;
    const sector = this.level.sector;
    makeButton(
      this,
      W / 2,
      mainY,
      final ? 'MAIN MENU' : win ? `SECTOR ${sector + 1}  ▶` : 'RETRY',
      () => (final ? this.scene.start('menu') : this.scene.restart({ sector: win ? sector + 1 : sector })),
      { depth: D + 3, color: win ? COLORS.cyan : COLORS.danger },
    );
    const row: [string, () => void][] = [
      ['HANGAR', () => this.scene.start('hangar')],
      final ? ['SECTORS', () => this.scene.start('sectors')] : ['MENU', () => this.scene.start('menu')],
    ];
    if (win) row.unshift(['REPLAY', () => this.scene.restart({ sector })]);
    const bw = row.length === 3 ? 300 : 400;
    row.forEach(([label, fn], i) => {
      makeButton(this, W / 2 + (i - (row.length - 1) / 2) * (bw + 24), rowY, label, fn, {
        depth: D + 3,
        color: 0x8a93c9,
        width: bw,
        height: 100,
        fontSize: 36,
      });
    });
  }

  // ---------------------------------------------------------------------
  // Pause menu, settings, hint

  private shake(duration: number, intensity: number): void {
    if (getSettings().screenShake) this.cameras.main.shake(duration, intensity);
  }

  private flash(duration: number, r: number, g: number, b: number): void {
    if (getSettings().screenShake) this.cameras.main.flash(duration, r, g, b);
  }

  private pause(): void {
    if (this.state !== 'play') return;
    this.state = 'paused';
    this.dragId = null;
    this.pendX = 0;
    this.pendY = 0;
    this.showPauseMenu();
  }

  private showPauseMenu(): void {
    const L = getLayout();
    const W = L.width;
    const H = L.height;
    const D = 250;
    this.pauseMenu?.destroy();
    const root = overlay(this, D, 0.8);
    this.pauseMenu = root;

    let y = Math.max(L.safeTop + 150, H * 0.13);
    root.add(
      this.add
        .text(W / 2, y, 'PAUSED', { fontFamily: FONT, fontSize: '110px', fontStyle: 'bold', color: '#e9fbff' })
        .setOrigin(0.5)
        .setShadow(0, 0, '#4fd8ff', 24, false, true),
    );
    y += 110;
    const serpent = this.level.serpent;
    root.add(
      this.add
        .text(W / 2, y, `Sector ${this.level.sector} · ${serpent.name} · ${SHAPE_NAMES[this.level.shape]} · ${DIFFICULTIES[this.level.difficulty].label}`, {
          fontFamily: FONT,
          fontSize: '32px',
          color: '#8a93c9',
        })
        .setOrigin(0.5),
    );
    y += 50;
    const about = this.add
      .text(W / 2, y, [blurbText(serpent), ...this.level.twists.map((t) => `${TWIST_INFO[t].name}: ${TWIST_INFO[t].blurb}`)].join('\n'), {
        fontFamily: FONT,
        fontSize: '28px',
        color: '#6b7299',
        align: 'center',
        lineSpacing: 6,
        wordWrap: { width: 900 },
      })
      .setOrigin(0.5, 0);
    root.add(about);
    y += Math.max(110, about.height + 50);

    // What you've picked up this sector.
    const lines = buildSummary(this.build);
    root.add(
      this.add
        .text(W / 2, y, 'THIS SECTOR', { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#ffd75a' })
        .setOrigin(0.5),
    );
    y += 44;
    const summary = lines.length ? lines.join('   ·   ') : 'No upgrades yet. Catch falling cargo!';
    const summaryText = this.add
      .text(W / 2, y, summary, {
        fontFamily: FONT,
        fontSize: '30px',
        color: '#c6cff5',
        align: 'center',
        lineSpacing: 10,
        wordWrap: { width: 940 },
      })
      .setOrigin(0.5, 0);
    root.add(summaryText);
    y += summaryText.height + 50;
    root.add(
      this.add
        .text(W / 2, y, `Hull ${this.hull}/${HULL_MAX}   ·   Rerolls left ${this.rerollsLeft}`, {
          fontFamily: FONT,
          fontSize: '30px',
          color: '#8a93c9',
        })
        .setOrigin(0.5),
    );

    const by = Math.max(y + 170, H * 0.56);
    root.add(makeButton(this, W / 2, by, 'RESUME', () => this.resume(), { color: COLORS.cyan }));
    const small = { width: 560, height: 104, fontSize: 40, color: 0x8a93c9 };
    root.add(
      makeButton(this, W / 2, by + 160, 'SETTINGS', () => openSettings(this, { depth: D + 20 }), small),
    );
    root.add(
      makeButton(
        this,
        W / 2,
        by + 290,
        'RESTART SECTOR',
        () =>
          confirmDialog(this, D + 20, 'Restart sector?', 'You will lose this run’s upgrades.', 'RESTART', () =>
            this.scene.restart({ sector: this.level.sector }),
          ),
        small,
      ),
    );
    root.add(
      makeButton(
        this,
        W / 2,
        by + 420,
        'QUIT TO MENU',
        () =>
          confirmDialog(this, D + 20, 'Quit sector?', 'This run ends with no rewards.', 'QUIT', () => this.scene.start('menu')),
        { ...small, color: COLORS.danger },
      ),
    );
  }

  /** Close the pause menu and count down so you aren't hit the instant play resumes. */
  private resume(): void {
    if (this.state !== 'paused' || this.resuming) return;
    this.pauseMenu?.destroy();
    this.pauseMenu = null;
    this.resuming = true;
    const L = getLayout();
    const steps = ['3', '2', '1'];
    steps.forEach((label, i) => {
      this.time.delayedCall(i * 420, () => {
        const t = this.add
          .text(L.width / 2, L.height * 0.45, label, { fontFamily: FONT, fontSize: '180px', fontStyle: 'bold', color: '#e9fbff' })
          .setOrigin(0.5)
          .setDepth(240)
          .setShadow(0, 0, '#4fd8ff', 30, false, true);
        this.tweens.add({ targets: t, scale: 1.6, alpha: 0, duration: 400, onComplete: () => t.destroy() });
      });
    });
    this.time.delayedCall(steps.length * 420, () => {
      this.resuming = false;
      this.pendX = 0;
      this.pendY = 0;
      if (this.state === 'paused') this.state = 'play';
    });
  }

  /** First run only: show how to fly until the player has dragged a bit. */
  private showHint(): void {
    const L = getLayout();
    const W = L.width;
    const y = (L.zoneTop + L.zoneBottom) / 2 - 40;
    const text = this.add
      .text(0, -120, 'DRAG ANYWHERE TO FLY', { fontFamily: FONT, fontSize: '46px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5)
      .setShadow(0, 0, '#000000', 14, false, true);
    const sub = this.add
      .text(0, -66, 'Your ship fires on its own', { fontFamily: FONT, fontSize: '30px', color: '#aab4e8' })
      .setOrigin(0.5)
      .setShadow(0, 0, '#000000', 12, false, true);
    const finger = this.add.circle(-160, 60, 34, 0xffffff, 0.85).setStrokeStyle(6, 0x4fd8ff);
    const trail = this.add.rectangle(0, 60, 320, 8, 0x4fd8ff, 0.4);
    this.hint = this.add.container(W / 2, y, [trail, finger, text, sub]).setDepth(120);
    this.tweens.add({ targets: finger, x: 160, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }

  private dismissHint(): void {
    if (!this.hint) return;
    const hint = this.hint;
    this.hint = null;
    updateSettings({ tutorialDone: true });
    this.tweens.killTweensOf(hint.list);
    this.tweens.add({ targets: hint, alpha: 0, duration: 300, onComplete: () => hint.destroy() });
  }
}
