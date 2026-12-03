export interface RunResult {
  win: boolean;
  /** Hull points lost this run. */
  hits: number;
  /** Furthest the serpent's head got, as a fraction of its route (0–1). */
  maxProgress: number;
  /** How much of the serpent was destroyed (0–1). */
  destroyed: number;
}

/** The head must stay behind this fraction of the route for the third star. */
export const FAR_LINE = 0.6;

export const STAR_GOALS: readonly { label: string; met: (r: RunResult) => boolean }[] = [
  { label: 'Destroy the serpent', met: (r) => r.win },
  { label: 'Take no hull damage', met: (r) => r.win && r.hits === 0 },
  { label: `Stop it before the gold marker`, met: (r) => r.win && r.maxProgress <= FAR_LINE },
];

/** Which star goals this run met (a loss meets none). */
export function starGoals(r: RunResult): boolean[] {
  return STAR_GOALS.map((g) => g.met(r));
}

export function starCount(r: RunResult): number {
  return starGoals(r).filter(Boolean).length;
}
