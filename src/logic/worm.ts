import { CHEST_HP_FACTOR } from './balance';

export type SegmentKind = 'body' | 'chest' | 'armor';

/** Which kind each segment is: cargo pods every `chestEvery`, armour every `armorEvery`. */
export function segmentKinds(count: number, chestEvery: number, armorEvery = 0): SegmentKind[] {
  const kinds: SegmentKind[] = [];
  for (let i = 0; i < count; i++) {
    if (chestEvery > 0 && (i + 1) % chestEvery === 0) kinds.push('chest');
    else if (armorEvery > 0 && (i + 1) % armorEvery === 0) kinds.push('armor');
    else kinds.push('body');
  }
  return kinds;
}

export interface Segment {
  readonly id: number;
  readonly kind: SegmentKind;
  hp: number;
  readonly maxHp: number;
  /** Distance along the path. Negative = still inside the wormhole. */
  d: number;
}

export interface WormOptions {
  count: number;
  segmentHp: number;
  headHp: number;
  /** Head speed along the path, px/s. */
  speed: number;
  /** Distance between neighbouring segments, px. */
  spacing: number;
  /** Every Nth segment is a cargo pod (0 = none). */
  chestEvery: number;
  /** Every Nth segment is an armour plate (0 = none); pods take priority. */
  armorEvery?: number;
  /** Armour plate HP as a multiple of `segmentHp`. */
  armorFactor?: number;
  /** How far the head is pushed back per segment destroyed, px. */
  knockback: number;
  /** How fast knockback is applied, px/s. */
  knockbackSpeed: number;
  /** How fast segments slide forward to close gaps, px/s. */
  catchUpSpeed: number;
  /** Random HP spread for body segments, as a fraction (0.3 = ±30%). */
  hpVariance?: number;
  rng?: () => number;
}

export interface HitResult {
  segment: Segment;
  killed: boolean;
}

/**
 * The serpent's state, independent of rendering. The head crawls forward along
 * the path; body segments trail behind it at fixed spacing. Destroyed segments
 * leave a gap that the rest of the body slides forward to close, and each kill
 * knocks the head back a little. The head is shielded until the body is gone.
 */
export class Worm {
  headD = 0;
  headHp: number;
  readonly headMaxHp: number;
  readonly segments: Segment[] = [];
  readonly totalSegments: number;
  private pendingKnockback = 0;

  constructor(private readonly opts: WormOptions) {
    const rng = opts.rng ?? Math.random;
    const variance = opts.hpVariance ?? 0.3;
    const kinds = segmentKinds(opts.count, opts.chestEvery, opts.armorEvery);
    kinds.forEach((kind, i) => {
      const scale =
        kind === 'chest' ? CHEST_HP_FACTOR : kind === 'armor' ? (opts.armorFactor ?? 3) : 1 - variance + rng() * variance * 2;
      const hp = Math.max(1, Math.round(opts.segmentHp * scale));
      this.segments.push({ id: i, kind, hp, maxHp: hp, d: -(i + 1) * opts.spacing });
    });
    this.totalSegments = opts.count;
    this.headHp = this.headMaxHp = Math.max(1, Math.round(opts.headHp));
  }

  get headVulnerable(): boolean {
    return this.segments.length === 0;
  }

  get dead(): boolean {
    return this.headHp <= 0;
  }

  /** 1 = untouched, 0 = destroyed. Counts the head as one extra segment. */
  get remainingFraction(): number {
    const remaining = this.segments.length + (this.dead ? 0 : this.headHp / this.headMaxHp);
    return remaining / (this.totalSegments + 1);
  }

  /** Push the head back along the path (applied smoothly over the next frames). */
  push(px: number): void {
    if (px > 0) this.pendingKnockback += px;
  }

  /** @param speedMult slow effects, e.g. 0.7 = 30% slower */
  update(dt: number, speedMult = 1): void {
    if (this.dead || dt <= 0) return;
    let move = this.opts.speed * Math.max(0, speedMult) * dt;
    if (this.pendingKnockback > 0) {
      const kb = Math.min(this.pendingKnockback, this.opts.knockbackSpeed * dt);
      this.pendingKnockback -= kb;
      move -= kb;
    }
    this.headD = Math.max(0, this.headD + move);

    const maxStep = this.opts.catchUpSpeed * dt;
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      const target = this.headD - (i + 1) * this.opts.spacing;
      const diff = target - seg.d;
      seg.d += diff > maxStep ? maxStep : diff < -maxStep ? -maxStep : diff;
    }
  }

  damageSegment(index: number, amount: number): HitResult {
    const segment = this.segments[index];
    if (!segment) throw new RangeError(`No segment at index ${index}`);
    segment.hp = Math.max(0, segment.hp - amount);
    const killed = segment.hp <= 0;
    if (killed) {
      this.segments.splice(index, 1);
      this.pendingKnockback += this.opts.knockback;
    }
    return { segment, killed };
  }

  /** Returns true if this hit killed the head. Ignored while shielded. */
  damageHead(amount: number): boolean {
    if (!this.headVulnerable || this.dead) return false;
    this.headHp = Math.max(0, this.headHp - amount);
    return this.headHp <= 0;
  }
}
