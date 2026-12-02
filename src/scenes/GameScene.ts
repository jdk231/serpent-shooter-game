import * as Phaser from 'phaser';
import { COLORS, FONT, TUNING } from '../config';
import { makeBackdrop, type Backdrop } from '../gfx/backdrop';
import { getLayout } from '../layout';
import { levelConfig, type LevelConfig } from '../logic/levels';
import { Path, type Vec2 } from '../logic/path';
import { loadSave, writeSave } from '../logic/save';
import { buildSerpentine } from '../logic/serpentine';
import { Worm, type Segment } from '../logic/worm';
import { makeButton } from '../ui/button';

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
  damage: number;
}

type State = 'play' | 'won' | 'lost';

const ADD = Phaser.BlendModes.ADD;
const BULLET_POOL = 100;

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

export class GameScene extends Phaser.Scene {
  private level!: LevelConfig;
  private path!: Path;
  private worm!: Worm;
  private backdrop!: Backdrop;
  private views = new Map<number, SegView>();

  private head!: Phaser.GameObjects.Image;
  private headLabel!: Phaser.GameObjects.Text;
  private shield!: Phaser.GameObjects.Image;
  private headFlash = 0;
  private headExposedShown = false;
  private wormhole!: Phaser.GameObjects.Image;

  private ship!: Phaser.GameObjects.Image;
  private engine!: Phaser.GameObjects.Image;
  private shipVX = 0;
  private bullets: Bullet[] = [];
  private fireTimer = 0;
  private gunSide = 1;
  private overcharge = 0;

  private dragId: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private pendX = 0;
  private pendY = 0;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;

  private defenseLine!: Phaser.GameObjects.Rectangle;
  private defenseGlow!: Phaser.GameObjects.Image;
  private progressFill!: Phaser.GameObjects.Rectangle;
  private overchargeText!: Phaser.GameObjects.Text;
  private emitBody!: Phaser.GameObjects.Particles.ParticleEmitter;
  private emitGold!: Phaser.GameObjects.Particles.ParticleEmitter;
  private emitHit!: Phaser.GameObjects.Particles.ParticleEmitter;

  private state: State = 'play';
  private readonly tmp: Vec2 = { x: 0, y: 0 };

  constructor() {
    super('game');
  }

  /** Scene instances are reused between runs, so reset all per-run state here. */
  init(data: { sector?: number }): void {
    this.level = levelConfig(data.sector ?? loadSave().sector);
    this.views = new Map();
    this.bullets = [];
    this.state = 'play';
    this.fireTimer = 0;
    this.gunSide = 1;
    this.overcharge = 0;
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
    this.worm = new Worm({
      count: this.level.segments,
      segmentHp: this.level.segmentHp,
      headHp: this.level.headHp,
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
      this.bullets.push({ sprite, active: false, damage: TUNING.bulletDamage });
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

    // --- HUD ------------------------------------------------------------
    this.add
      .text(40, L.hudY, `SECTOR ${this.level.sector}`, { fontFamily: FONT, fontSize: '40px', fontStyle: 'bold', color: '#bfe9ff' })
      .setOrigin(0, 0.5)
      .setDepth(100);
    const barW = 480;
    const barX = W - 40 - barW;
    this.add
      .text(barX, L.hudY - 34, 'SERPENT', { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: '#c9a3ff' })
      .setOrigin(0, 0.5)
      .setDepth(100);
    this.add.rectangle(barX, L.hudY + 6, barW, 22, 0x1b1f3a).setOrigin(0, 0.5).setStrokeStyle(3, 0x4a3f8a).setDepth(100);
    this.progressFill = this.add.rectangle(barX, L.hudY + 6, barW, 22, COLORS.magenta).setOrigin(0, 0.5).setDepth(101);
    this.overchargeText = this.add
      .text(W / 2, L.hudY + 90, 'OVERCHARGE', { fontFamily: FONT, fontSize: '44px', fontStyle: 'bold', color: '#ffd75a' })
      .setOrigin(0.5)
      .setDepth(100)
      .setVisible(false);

    this.banner(`SECTOR ${this.level.sector}`, '#e9fbff');

    // --- Input: relative drag, so your thumb never hides the ship -------
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.dragId !== null) return;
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

    if (this.state === 'play') {
      this.updateShip(dt);
      this.worm.update(dt);
    }
    this.layoutWorm(dt);
    if (this.state === 'play') this.updateFiring(dt);
    this.updateBullets(dt, this.state === 'play');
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
      .text(0, 0, String(seg.hp), {
        fontFamily: FONT,
        fontSize: '30px',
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

  private layoutWorm(dt: number): void {
    const spacing = TUNING.spacing;
    const p = this.tmp;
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
        v.label.setText(String(Math.ceil(seg.hp)));
      }
      v.label.setPosition(p.x, p.y).setVisible(emerge >= 1);
    }

    if (this.worm.dead) return;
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
      if (!this.headExposedShown) {
        this.headExposedShown = true;
        this.banner('SHIELD DOWN!', '#ffd75a');
        this.emitHit.explode(30, hp.x, hp.y);
      }
      this.headLabel.setVisible(true).setPosition(hp.x, hp.y - 82).setText(String(Math.ceil(this.worm.headHp)));
    }
  }

  // ---------------------------------------------------------------------
  // Player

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
    this.overcharge = Math.max(0, this.overcharge - dt);
    const interval = TUNING.fireInterval * (this.overcharge > 0 ? TUNING.overchargeFireMult : 1);
    this.fireTimer -= dt;
    while (this.fireTimer <= 0) {
      this.fireTimer += interval;
      this.fire();
    }
  }

  private fire(): void {
    const b = this.bullets.find((x) => !x.active);
    if (!b) return;
    b.active = true;
    b.damage = TUNING.bulletDamage;
    const x = this.ship.x + this.gunSide * TUNING.gunOffset;
    this.gunSide = -this.gunSide;
    b.sprite.setPosition(x, this.ship.y - 50).setVisible(true);
    if (this.overcharge > 0) b.sprite.setTint(0xffd75a);
    else b.sprite.clearTint();
  }

  private updateBullets(dt: number, collide: boolean): void {
    const step = TUNING.bulletSpeed * dt;
    const segR = TUNING.segRadius + TUNING.bulletRadius;
    const segR2 = segR * segR;
    const headR = TUNING.headRadius + TUNING.bulletRadius;
    const segs = this.worm.segments;

    for (const b of this.bullets) {
      if (!b.active) continue;
      const s = b.sprite;
      const y0 = s.y;
      const y1 = y0 - step;
      s.y = y1;
      if (y1 < -60) {
        this.killBullet(b);
        continue;
      }
      if (!collide) continue;

      // Swept test: the bullet travelled straight up from y0 to y1 this frame,
      // so find the first (lowest) thing it touched along that line.
      let hitIndex = -1;
      let hitY = -Infinity;
      for (let i = 0; i < segs.length; i++) {
        const v = this.views.get(segs[i].id)!;
        if (!v.hittable || v.y <= hitY) continue;
        const dx = s.x - v.x;
        const cy = Phaser.Math.Clamp(v.y, y1, y0);
        const dy = cy - v.y;
        if (dx * dx + dy * dy <= segR2) {
          hitIndex = i;
          hitY = v.y;
        }
      }
      let hitHead = false;
      if (this.worm.headVulnerable && !this.worm.dead && this.head.y > hitY) {
        const dx = s.x - this.head.x;
        const cy = Phaser.Math.Clamp(this.head.y, y1, y0);
        const dy = cy - this.head.y;
        hitHead = dx * dx + dy * dy <= headR * headR;
      }

      if (hitHead) {
        this.killBullet(b);
        this.hitHead(b.damage, s.x, this.head.y + TUNING.headRadius * 0.6);
      } else if (hitIndex >= 0) {
        this.killBullet(b);
        this.hitSegment(hitIndex, b.damage, s.x, hitY + TUNING.segRadius * 0.7);
      }
    }
  }

  private killBullet(b: Bullet): void {
    b.active = false;
    b.sprite.setVisible(false);
  }

  private hitSegment(index: number, damage: number, x: number, y: number): void {
    const { segment, killed } = this.worm.damageSegment(index, damage);
    const v = this.views.get(segment.id)!;
    v.flash = 0.05;
    this.emitHit.explode(3, x, y);
    if (!killed) return;

    if (segment.kind === 'chest') {
      this.emitGold.explode(36, v.x, v.y);
      this.overcharge = TUNING.overchargeDuration;
      this.cameras.main.shake(120, 0.004);
    } else {
      this.emitBody.explode(16, v.x, v.y);
    }
    v.sprite.destroy();
    v.label.destroy();
    this.views.delete(segment.id);
  }

  private hitHead(damage: number, x: number, y: number): void {
    const killed = this.worm.damageHead(damage);
    this.headFlash = 0.05;
    this.emitHit.explode(3, x, y);
    if (!killed) return;
    this.emitBody.explode(80, this.head.x, this.head.y);
    this.emitGold.explode(40, this.head.x, this.head.y);
    this.cameras.main.shake(350, 0.012);
    this.head.setVisible(false);
    this.shield.setVisible(false);
    this.headLabel.setVisible(false);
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

    const danger = this.worm.dead ? 0 : Phaser.Math.Clamp((this.worm.headD / this.path.length - 0.6) / 0.4, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(t * (3 + danger * 9));
    this.defenseLine.setAlpha(0.35 + 0.4 * danger + 0.25 * pulse * (0.3 + danger));
    this.defenseGlow.setAlpha(0.12 + 0.55 * danger * pulse);

    this.progressFill.scaleX = this.worm.remainingFraction;

    const oc = this.overcharge > 0 && this.state === 'play';
    this.overchargeText.setVisible(oc);
    if (oc) this.overchargeText.setAlpha(0.6 + 0.4 * Math.sin(t * 12)).setText(`OVERCHARGE ${this.overcharge.toFixed(1)}s`);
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

  private checkEnd(): void {
    if (this.worm.dead) this.finish(true);
    else if (this.worm.headD >= this.path.length) this.finish(false);
  }

  private finish(win: boolean): void {
    this.state = win ? 'won' : 'lost';
    if (win) {
      const save = loadSave();
      const next = this.level.sector + 1;
      writeSave({ sector: Math.max(save.sector, next), bestSector: Math.max(save.bestSector, next) });
    } else {
      this.cameras.main.shake(450, 0.014);
      this.cameras.main.flash(300, 255, 40, 80);
    }
    this.time.delayedCall(win ? 1100 : 700, () => this.showResult(win));
  }

  private showResult(win: boolean): void {
    const L = getLayout();
    const W = L.width;
    const H = L.height;
    // Full-screen blocker so taps don't fall through to the game.
    this.add.rectangle(0, 0, W, H, 0x02030a, 0.75).setOrigin(0).setDepth(200).setInteractive();
    this.add
      .text(W / 2, H * 0.36, win ? 'SECTOR CLEARED' : 'HULL BREACHED', {
        fontFamily: FONT,
        fontSize: '96px',
        fontStyle: 'bold',
        color: win ? '#7ff3ff' : '#ff5577',
      })
      .setOrigin(0.5)
      .setDepth(201);
    this.add
      .text(W / 2, H * 0.36 + 100, win ? 'The serpent is destroyed.' : 'The serpent reached the defense line.', {
        fontFamily: FONT,
        fontSize: '38px',
        color: '#aab4e8',
      })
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
