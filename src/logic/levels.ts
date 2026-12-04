import { BASE_DPS, CHEST_HP_FACTOR, CHESTS_PER_SECTOR, HIT_RATE } from './balance';
import { DIFFICULTIES, type Difficulty } from './difficulty';
import { SERPENTS, type SerpentKind, type SerpentType } from './serpents';
import type { PathShape } from './shapes';
import type { Twist } from './twists';
import { segmentKinds } from './worm';

export interface LevelConfig {
  sector: number;
  difficulty: Difficulty;
  shape: PathShape;
  serpent: SerpentType;
  /** Special behaviours for this sector (lunges, rage). */
  twists: readonly Twist[];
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
  /** Whether the serpent fires spores at all (not in the first sectors). */
  spores: boolean;
  /** Average seconds between serpent spore shots. */
  sporeInterval: number;
  sporeSpeed: number;
}

/** The campaign is 30 hand-built sectors. */
export const SECTOR_COUNT = 30;
/** Every 5th sector is a boss; the last one is the final boss. */
export const BOSS_EVERY = 5;
/** The serpent only starts firing spores from this sector on. */
export const SPORES_FROM = 9;

interface SectorDef {
  shape: PathShape;
  kind: SerpentKind;
  twists: readonly Twist[];
  /**
   * Nudge on top of the pressure curve, so the campaign has a rhythm: a
   * breather after each boss, a spike just before the next.
   */
  bump: number;
}

const S = (shape: PathShape, kind: SerpentKind, twists: readonly Twist[] = [], bump = 0): SectorDef => ({
  shape,
  kind,
  twists,
  bump,
});
const SURGE: readonly Twist[] = ['surge'];
const RAGE: readonly Twist[] = ['enrage'];
const BOTH: readonly Twist[] = ['surge', 'enrage'];

/** Sector 1 is SECTORS[0]. Never the same route twice in a row. */
const SECTORS: readonly SectorDef[] = [
  // 1–8: no spores yet. Learn to fly and shoot; the serpent surges and enrages.
  S('serpentine', 'void'),
  S('wave', 'void', SURGE),
  S('serpentine', 'viper'),
  S('zigzag', 'ironback', RAGE),
  S('spiral', 'leviathan', RAGE),
  S('loops', 'void', SURGE, -0.05),
  S('wave', 'ironback', SURGE),
  S('zigzag', 'viper', RAGE, 0.05),
  // 9–15: it fires back.
  S('spiral', 'sporemaw'),
  S('serpentine', 'leviathan', RAGE),
  S('loops', 'void', SURGE, -0.1),
  S('zigzag', 'sporemaw'),
  S('wave', 'viper', RAGE),
  S('loops', 'ironback', SURGE, 0.05),
  S('zigzag', 'leviathan', SURGE),
  // 16–20: hangar upgrades start to matter.
  S('wave', 'void', BOTH, -0.1),
  S('spiral', 'viper'),
  S('serpentine', 'ironback', RAGE),
  S('loops', 'sporemaw', SURGE, 0.05),
  S('spiral', 'leviathan', RAGE),
  // 21–25
  S('serpentine', 'viper', [], -0.1),
  S('loops', 'ironback', SURGE),
  S('zigzag', 'sporemaw', RAGE),
  S('wave', 'viper', SURGE, 0.05),
  S('loops', 'leviathan', BOTH),
  // 26–30: the gauntlet.
  S('zigzag', 'ironback', [], -0.05),
  S('serpentine', 'sporemaw', SURGE),
  S('zigzag', 'viper', RAGE, 0.05),
  S('wave', 'ironback', BOTH, 0.08),
  S('spiral', 'eclipse', BOTH),
];

export function clampSector(sector: number): number {
  return Math.min(SECTOR_COUNT, Math.max(1, Math.floor(sector)));
}

/** Path shape, serpent type and twists for a sector. */
export function sectorPlan(sector: number): { shape: PathShape; kind: SerpentKind; twists: readonly Twist[] } {
  const { shape, kind, twists } = SECTORS[clampSector(sector) - 1];
  return { shape, kind, twists };
}

/**
 * How much damage the serpent soaks, as a multiple of the starting blaster
 * (see LevelConfig.pressure). A good run with no hangar upgrades averages
 * about 1.65× the starting blaster (estimatePower in upgrades.ts), so the
 * first sectors are winnable as-is and the curve meets that around sector 6.
 * After that it climbs about as fast as hangar upgrades can keep up, so
 * pushing on means replaying sectors for cards and coins.
 */
export function basePressure(sector: number): number {
  const n = clampSector(sector);
  if (n <= 6) return 1.3 + 0.075 * (n - 1);
  return 1.675 + 0.0885 * (n - 6);
}

/** Surges and rage shorten the serpent's effective breach time, so it gets a little less HP. */
const TWIST_PRESSURE: Record<Twist, number> = { surge: 0.9, enrage: 0.93 };

export function levelConfig(sector: number, difficulty: Difficulty = 'medium'): LevelConfig {
  const n = clampSector(sector) - 1;
  const def = SECTORS[n];
  const serpent = SERPENTS[def.kind];
  const d = DIFFICULTIES[difficulty];
  const segments = Math.round(Math.min(40 + n * 4, 120) * serpent.segmentMult);
  const sporeBase = Math.max(0.75, 2.2 - 0.09 * (n - (SPORES_FROM - 1)));
  const twistMult = def.twists.reduce((m, t) => m * TWIST_PRESSURE[t], 1);
  return {
    sector: n + 1,
    difficulty,
    shape: def.shape,
    serpent,
    twists: def.twists,
    rows: Math.min(4 + Math.floor(n / 4), 6),
    segments,
    breachTime: (Math.max(44, 54 - 0.4 * n) / serpent.speedMult) * d.breachMult,
    chestEvery: Math.max(5, Math.round(segments / CHESTS_PER_SECTOR)),
    startSide: n % 2 === 0 ? 'left' : 'right',
    pressure: (basePressure(n + 1) + def.bump + serpent.pressureBonus) * twistMult * d.pressureMult,
    spores: n + 1 >= SPORES_FROM,
    sporeInterval: Math.max(0.6, sporeBase / serpent.sporeRateMult) * d.sporeIntervalMult,
    sporeSpeed: Math.min(540 + 15 * n, 820) * serpent.sporeSpeedMult * d.sporeSpeedMult,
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
