import { BASE_DPS, CHEST_HP_FACTOR, CHESTS_PER_SECTOR, HEAD_HP_FACTOR, HIT_RATE } from './balance';

export interface LevelConfig {
  sector: number;
  rows: number;
  segments: number;
  /** Head speed along the path, px/s. */
  speed: number;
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

export function levelConfig(sector: number): LevelConfig {
  const n = Math.max(1, Math.floor(sector)) - 1;
  const segments = Math.min(40 + n * 5, 120);
  return {
    sector: n + 1,
    rows: Math.min(4 + Math.floor(n / 3), 6),
    segments,
    speed: Math.min(70 + n * 3, 110),
    chestEvery: Math.max(5, Math.round(segments / CHESTS_PER_SECTOR)),
    startSide: n % 2 === 0 ? 'left' : 'right',
    pressure: Math.min(0.8 + 0.07 * n, 1.6),
    sporeInterval: Math.max(0.9, 2.6 - 0.12 * n),
    sporeSpeed: Math.min(520 + 14 * n, 780),
  };
}

/**
 * Size the serpent's HP from how long it takes to reach the defense line, so
 * difficulty stays the same on every screen size and path shape.
 */
export function hpBudget(level: LevelConfig, pathLength: number): { segmentHp: number; headHp: number } {
  const breachSeconds = pathLength / level.speed;
  const pool = level.pressure * breachSeconds * BASE_DPS * HIT_RATE;
  const chests = Math.floor(level.segments / level.chestEvery);
  const weight = level.segments - chests + chests * CHEST_HP_FACTOR + HEAD_HP_FACTOR;
  const segmentHp = Math.max(1, Math.round(pool / weight));
  return { segmentHp, headHp: segmentHp * HEAD_HP_FACTOR };
}
