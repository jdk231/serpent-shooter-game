export type Difficulty = 'easy' | 'medium' | 'hard';

export interface DifficultyDef {
  id: Difficulty;
  label: string;
  /** One line for the menu. */
  blurb: string;
  color: number;
  /** Multiplies serpent HP (via the sector's pressure). */
  pressureMult: number;
  /** Multiplies the time the serpent takes to reach the line (higher = slower serpent). */
  breachMult: number;
  /** Multiplies seconds between spore shots (higher = fewer spores). */
  sporeIntervalMult: number;
  sporeSpeedMult: number;
  /** Multiplies coins earned. */
  coinMult: number;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyDef> = {
  easy: {
    id: 'easy',
    label: 'EASY',
    blurb: 'Softer serpents, fewer spores · Coins ×0.75',
    color: 0x3ddc84,
    pressureMult: 0.8,
    breachMult: 1.12,
    sporeIntervalMult: 1.4,
    sporeSpeedMult: 0.88,
    coinMult: 0.75,
  },
  medium: {
    id: 'medium',
    label: 'MEDIUM',
    blurb: 'The intended challenge · Coins ×1',
    color: 0x4fd8ff,
    pressureMult: 1,
    breachMult: 1,
    sporeIntervalMult: 1,
    sporeSpeedMult: 1,
    coinMult: 1,
  },
  hard: {
    id: 'hard',
    label: 'HARD',
    blurb: 'Tougher, faster serpents, spore storms · Coins ×1.5',
    color: 0xff3355,
    pressureMult: 1.15,
    breachMult: 0.9,
    sporeIntervalMult: 0.72,
    sporeSpeedMult: 1.12,
    coinMult: 1.5,
  },
};

export const DIFFICULTY_ORDER: readonly Difficulty[] = ['easy', 'medium', 'hard'];

export function isDifficulty(v: unknown): v is Difficulty {
  return typeof v === 'string' && (DIFFICULTY_ORDER as readonly string[]).includes(v);
}
