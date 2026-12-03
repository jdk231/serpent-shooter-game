import { BASE_DPS, CHEST_HP_FACTOR, CHESTS_PER_SECTOR, HIT_RATE } from './balance';
import { pick, seeded } from './rng';
import { SERPENTS, type SerpentKind, type SerpentType } from './serpents';
import type { PathShape } from './shapes';
import { segmentKinds } from './worm';

export interface LevelConfig {
  sector: number;
  shape: PathShape;
  serpent: SerpentType;
  rows: number;
  segments: number;
  /**
   * Seconds the head takes to reach the defense line if nothing slows it.
   * The game derives speed from this and the route length, so every path
   * shape takes about as long.
   */
  breachTime: number;
  chestEvery: number;
  startSide: 'left' | 'right';
  /**
   * How much damage the serpent can soak, relative to what the un-upgraded
   * blaster deals before the serpent breaks through. 1.0 = you'd need a
   * perfect run with no upgrades; above 1 you need upgrades to win.
   */
  pressure: number;
  /** Average seconds between serpent spore shots. */
  sporeInterval: number;
  sporeSpeed: number;
}

/** Every 5th sector is a boss. */
export const BOSS_EVERY = 5;

/** The first ten sectors are hand-picked to introduce one new thing at a time. */
const AUTHORED: readonly [PathShape, SerpentKind][] = [
  ['serpentine', 'void'],
  ['wave', 'void'],
  ['serpentine', 'viper'],
  ['zigzag', 'ironback'],
  ['spiral', 'leviathan'],
  ['loops', 'sporemaw'],
  ['wave', 'ironback'],
  ['zigzag', 'viper'],
  ['spiral', 'sporemaw'],
  ['serpentine', 'leviathan'],
];

const SHAPES: readonly PathShape[] = ['serpentine', 'wave', 'zigzag', 'spiral', 'loops'];
const NORMAL_KINDS: readonly SerpentKind[] = ['void', 'viper', 'ironback', 'sporemaw'];

/** Path shape and serpent type for a sector. Always the same for the same sector. */
export function sectorPlan(sector: number): { shape: PathShape; kind: SerpentKind } {
  const s = Math.max(1, Math.floor(sector));
  if (s <= AUTHORED.length) {
    const [shape, kind] = AUTHORED[s - 1];
    return { shape, kind };
  }
  let plan = planCache.get(s);
  if (!plan) {
    plan = randomPlan(s);
    planCache.set(s, plan);
  }
  return plan;
}

const planCache = new Map<number, { shape: PathShape; kind: SerpentKind }>();

/** Random but seeded by the sector number; never repeats the previous sector's shape or serpent. */
function randomPlan(s: number): { shape: PathShape; kind: SerpentKind } {
  const rng = seeded(s * 7919 + 17);
  const prev = s - 1 > AUTHORED.length ? sectorPlan(s - 1) : { shape: AUTHORED[AUTHORED.length - 1][0], kind: null };
  const shape = pick(rng, SHAPES.filter((x) => x !== prev.shape));
  const kind = s % BOSS_EVERY === 0 ? 'leviathan' : pick(rng, NORMAL_KINDS.filter((k) => k !== prev.kind));
  return { shape, kind };
}

/**
 * Pressure rises quickly through the first dozen sectors (in-run upgrades are
 * enough), then keeps climbing slowly, which is where permanent weapon
 * upgrades from the hangar come in.
 */
export function basePressure(sector: number): number {
  const n = Math.max(1, Math.floor(sector)) - 1;
  const early = Math.min(0.8 + 0.07 * n, 1.6);
  const late = 0.045 * Math.max(0, n - 11);
  return Math.min(early + late, 3.2);
}

export function levelConfig(sector: number): LevelConfig {
  const n = Math.max(1, Math.floor(sector)) - 1;
  const { shape, kind } = sectorPlan(n + 1);
  const serpent = SERPENTS[kind];
  const segments = Math.round(Math.min(40 + n * 5, 120) * serpent.segmentMult);
  return {
    sector: n + 1,
    shape,
    serpent,
    rows: Math.min(4 + Math.floor(n / 3), 6),
    segments,
    breachTime: Math.max(48, 56 - 0.5 * n) / serpent.speedMult,
    chestEvery: Math.max(5, Math.round(segments / CHESTS_PER_SECTOR)),
    startSide: n % 2 === 0 ? 'left' : 'right',
    pressure: basePressure(n + 1) + serpent.pressureBonus,
    sporeInterval: Math.max(0.7, Math.max(0.9, 2.6 - 0.12 * n) / serpent.sporeRateMult),
    sporeSpeed: Math.min(520 + 14 * n, 780) * serpent.sporeSpeedMult,
  };
}

/** Head speed (px/s) that reaches the defense line in `breachTime`. */
export function levelSpeed(level: LevelConfig, pathLength: number): number {
  return pathLength / level.breachTime;
}

/**
 * Size the serpent's HP from how long it takes to reach the defense line, so
 * difficulty stays the same on every screen size and path shape.
 */
export function hpBudget(level: LevelConfig): { segmentHp: number; headHp: number } {
  const pool = level.pressure * level.breachTime * BASE_DPS * HIT_RATE;
  const { serpent } = level;
  let weight = serpent.headFactor;
  for (const kind of segmentKinds(level.segments, level.chestEvery, serpent.armorEvery)) {
    weight += kind === 'chest' ? CHEST_HP_FACTOR : kind === 'armor' ? serpent.armorFactor : 1;
  }
  const segmentHp = Math.max(1, Math.round(pool / weight));
  return { segmentHp, headHp: segmentHp * serpent.headFactor };
}
