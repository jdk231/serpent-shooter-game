export interface LevelConfig {
  sector: number;
  rows: number;
  segments: number;
  segmentHp: number;
  headHp: number;
  /** Head speed along the path, px/s. */
  speed: number;
  chestEvery: number;
  startSide: 'left' | 'right';
}

/**
 * Difficulty curve. Placeholder until permanent upgrades exist — once the card
 * system lands, HP growth can be steeper because the player scales too.
 */
export function levelConfig(sector: number): LevelConfig {
  const n = Math.max(1, Math.floor(sector)) - 1;
  return {
    sector: n + 1,
    rows: Math.min(4 + Math.floor(n / 3), 6),
    segments: Math.min(36 + n * 8, 140),
    segmentHp: Math.round(3 * Math.pow(1.25, n)),
    headHp: Math.round(30 * Math.pow(1.25, n)),
    speed: Math.min(58 + n * 4, 110),
    chestEvery: 9,
    startSide: n % 2 === 0 ? 'left' : 'right',
  };
}
