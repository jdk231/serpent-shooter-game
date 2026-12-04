/** Special serpent behaviours a sector can have. */
export type Twist = 'surge' | 'enrage';

export const TWIST_INFO: Record<Twist, { name: string; blurb: string; color: string }> = {
  surge: { name: 'SURGES', blurb: 'Lunges forward every few seconds. Watch for the glow.', color: '#ffb347' },
  enrage: { name: 'ENRAGES', blurb: 'Speeds up at half health, and again near the end.', color: '#ff5577' },
};

export const SURGE = {
  /** Seconds before the first lunge. */
  first: 7,
  /** Seconds between lunges. */
  period: 9,
  /** Warning glow before each lunge. */
  warn: 0.9,
  duration: 1.6,
  speed: 2.4,
} as const;

/** Rage stages: speed multiplier once the serpent is down to `below` of its size. */
export const RAGE = [
  { below: 0.5, speed: 1.3 },
  { below: 0.25, speed: 1.6 },
] as const;

export type TemperEvent = 'warn' | 'surge' | 'rage1' | 'rage2';

/**
 * Tracks surges and rage for one run. Call update() every frame; it returns
 * the serpent's speed multiplier and reports events for the game to show.
 */
export class Temper {
  private clock = 0;
  private nextSurge: number = SURGE.first;
  private surgeLeft = 0;
  private warned = false;
  rage = 0;

  constructor(private readonly twists: readonly Twist[]) {}

  get surging(): boolean {
    return this.surgeLeft > 0;
  }

  /** 0..1 while the warning glow builds up before a lunge. */
  get warning(): number {
    if (!this.twists.includes('surge') || this.surgeLeft > 0) return 0;
    const until = this.nextSurge - this.clock;
    return until <= SURGE.warn ? 1 - until / SURGE.warn : 0;
  }

  update(dt: number, remaining: number, events: TemperEvent[] = []): number {
    this.clock += dt;
    if (this.twists.includes('surge')) {
      if (this.surgeLeft > 0) {
        this.surgeLeft -= dt;
      } else {
        if (!this.warned && this.nextSurge - this.clock <= SURGE.warn) {
          this.warned = true;
          events.push('warn');
        }
        if (this.clock >= this.nextSurge) {
          this.surgeLeft = SURGE.duration;
          this.nextSurge = this.clock + SURGE.duration + SURGE.period;
          this.warned = false;
          events.push('surge');
        }
      }
    }
    if (this.twists.includes('enrage')) {
      while (this.rage < RAGE.length && remaining <= RAGE[this.rage].below) {
        this.rage++;
        events.push(this.rage === 1 ? 'rage1' : 'rage2');
      }
    }
    const surge = this.surgeLeft > 0 ? SURGE.speed : 1;
    const rage = this.rage > 0 ? RAGE[this.rage - 1].speed : 1;
    return surge * rage;
  }
}
