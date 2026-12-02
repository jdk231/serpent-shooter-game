export interface SaveData {
  /** Next sector to play. */
  sector: number;
  bestSector: number;
}

const KEY = 'star-serpent/save/v1';
const DEFAULT: SaveData = { sector: 1, bestSector: 1 };

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const sector = Number.isFinite(parsed.sector) ? Math.max(1, Math.floor(parsed.sector!)) : 1;
    const best = Number.isFinite(parsed.bestSector) ? Math.max(sector, Math.floor(parsed.bestSector!)) : sector;
    return { sector, bestSector: best };
  } catch {
    return { ...DEFAULT };
  }
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Private mode / storage blocked: progress just won't persist.
  }
}
