import { isDifficulty, type Difficulty } from './difficulty';

export interface Settings {
  difficulty: Difficulty;
  /** Ship movement per finger movement (1 = 1:1). */
  dragSensitivity: number;
  /** Camera shake and flashes on hits and explosions. */
  screenShake: boolean;
  /** HP numbers on body segments. */
  hpNumbers: boolean;
  /** The "drag anywhere to fly" hint has been seen. */
  tutorialDone: boolean;
}

export const SENSITIVITY_MIN = 0.5;
export const SENSITIVITY_MAX = 2.5;
export const SENSITIVITY_STEP = 0.25;

const KEY = 'star-serpent/settings/v1';

export function defaultSettings(): Settings {
  return { difficulty: 'medium', dragSensitivity: 1, screenShake: true, hpNumbers: true, tutorialDone: false };
}

export function clampSensitivity(v: number): number {
  const stepped = Math.round(v / SENSITIVITY_STEP) * SENSITIVITY_STEP;
  return Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, stepped));
}

export function parseSettings(raw: unknown): Settings {
  const s = defaultSettings();
  if (!raw || typeof raw !== 'object') return s;
  const o = raw as Record<string, unknown>;
  if (typeof o.dragSensitivity === 'number' && Number.isFinite(o.dragSensitivity)) {
    s.dragSensitivity = clampSensitivity(o.dragSensitivity);
  }
  if (isDifficulty(o.difficulty)) s.difficulty = o.difficulty;
  if (typeof o.screenShake === 'boolean') s.screenShake = o.screenShake;
  if (typeof o.hpNumbers === 'boolean') s.hpNumbers = o.hpNumbers;
  if (typeof o.tutorialDone === 'boolean') s.tutorialDone = o.tutorialDone;
  return s;
}

let cached: Settings | null = null;

/** Current settings (read from storage once, then kept in memory). */
export function getSettings(): Settings {
  if (!cached) {
    try {
      const raw = localStorage.getItem(KEY);
      cached = parseSettings(raw ? JSON.parse(raw) : null);
    } catch {
      cached = defaultSettings();
    }
  }
  return cached;
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const next = parseSettings({ ...getSettings(), ...patch });
  cached = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: settings last for this session only.
  }
  return next;
}
