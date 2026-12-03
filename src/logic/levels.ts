import { BASE_DPS, CHEST_HP_FACTOR, CHESTS_PER_SECTOR, HIT_RATE } from './balance';
import { DIFFICULTIES, type Difficulty } from './difficulty';
import { SERPENTS, type SerpentKind, type SerpentType } from './serpents';
import type { PathShape } from './shapes';
import { segmentKinds } from './worm';

export interface LevelConfig {
  sector: number;
  difficulty: Difficulty;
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

/** The campaign is 30 hand-built sectors. */
export const SECTOR_COUNT = 30;
/** Every 5th sector is a boss; the last one is the final boss. */
export const BOSS_EVERY = 5;

interface SectorDef {
  shape: PathShape;
  kind: SerpentKind;
  /**
   * Nudge on top of the pressure curve, so the campaign has a rhythm: a
   * breather after each boss, a spike just before the next.
   */
  bump: number;
}

const S = (shape: PathShape, kind: SerpentKind, bump = 0): SectorDef => ({ shape, kind, bump });

/** Sector 1 is SECTORS[0]. Never the same route twice in a row. */
const SECTORS: readonly SectorDef[] = [
  // 1–5: one new thing at a time.
  S('serpentine', 'void'),
  S('wave', 'void'),
  S('serpentine', 'viper'),
  S('zigzag', 'ironback'),
  S('spiral', 'leviathan'),
  // 6–10: every serpent type, every route.
  S('loops', 'sporemaw', -0.1),
  S('wave', 'ironback'),
  S('zigzag', 'viper'),
  S('spiral', 'sporemaw', 0.05),
  S('serpentine', 'leviathan'),
  // 11–15: longer serpents, more rows.
  S('loops', 'void', -0.1),
  S('zigzag', 'sporemaw'),
  S('wave', 'viper'),
  S('loops', 'ironback', 0.05),
  S('zigzag', 'leviathan'),
  // 16–20: hangar upgrades start to matter.
  S('wave', 'void', -0.1),
  S('spiral', 'viper'),
  S('serpentine', 'ironback'),
  S('loops', 'sporemaw', 0.05),
  S('spiral', 'leviathan'),
  // 21–25
  S('serpentine', 'viper', -0.1),
  S('loops', 'ironback'),
  S('zigzag', 'sporemaw'),
  S('wave', 'viper', 0.05),
  S('loops', 'leviathan'),
  // 26–30: the gauntlet.
  S('zigzag', 'ironback', -0.05),
  S('serpentine', 'sporemaw'),
  S('zigzag', 'viper', 0.05),
  S('wave', 'ironback', 0.08),
  S('spiral', 'eclipse'),
];

export function clampSector(sector: number): number {
  return Math.min(SECTOR_COUNT, Math.max(1, Math.floor(sector)));
}

/** Path shape and serpent type for a sector. */
export function sectorPlan(sector: number): { shape: PathShape; kind: SerpentKind } {
  const { shape, kind } = SECTORS[clampSector(sector) - 1];
  return { shape, kind };
}

/**
 * Pressure climbs fast through the first dozen sectors (in-run upgrades are
 * enough), then keeps climbing slowly, which is where permanent weapon
 * upgrades from the hangar come in.
 */
export function basePressure(sector: number): number {
  const n = clampSector(sector) - 1;
  const early = Math.min(1 + 0.075 * n, 1.9);
  const late = 0.045 * Math.max(0, n - 12);
  return early + late;
}

export function levelConfig(sector: number, difficulty: Difficulty = 'medium'): LevelConfig {
  const n = clampSector(sector) - 1;
  const def = SECTORS[n];
  const serpent = SERPENTS[def.kind];
  const d = DIFFICULTIES[difficulty];
  const segments = Math.round(Math.min(40 + n * 4, 120) * serpent.segmentMult);
  const sporeBase = Math.max(0.75, 2.2 - 0.09 * n);
  return {
    sector: n + 1,
    difficulty,
    shape: def.shape,
    serpent,
    rows: Math.min(4 + Math.floor(n / 4), 6),
    segments,
    breachTime: (Math.max(44, 54 - 0.4 * n) / serpent.speedMult) * d.breachMult,
    chestEvery: Math.max(5, Math.round(segments / CHESTS_PER_SECTOR)),
    startSide: n % 2 === 0 ? 'left' : 'right',
    pressure: (basePressure(n + 1) + def.bump + serpent.pressureBonus) * d.pressureMult,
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
