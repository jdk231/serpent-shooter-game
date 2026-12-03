import { ARMORY, WEAPON_KEYS, armory, upgradeCost, type Reward, type WeaponKey } from './economy';
import { SECTOR_COUNT } from './levels';

export interface WeaponSave {
  /** Permanent level; 0 = still locked. */
  level: number;
  cards: number;
}

export interface SaveData {
  version: 2;
  /** Highest sector you can play (one past your best clear, up to the last sector). */
  unlockedSector: number;
  /** Best star count per sector, keyed by sector number. */
  stars: Record<string, number>;
  coins: number;
  diamonds: number;
  weapons: Record<WeaponKey, WeaponSave>;
}

const KEY = 'star-serpent/save/v2';
const LEGACY_KEY = 'star-serpent/save/v1';

/** New players start with enough diamonds for one Cargo Crate. */
export const STARTING_DIAMONDS = 25;

export function defaultSave(): SaveData {
  const weapons = {} as Record<WeaponKey, WeaponSave>;
  for (const a of ARMORY) weapons[a.key] = { level: a.unlock ? 0 : 1, cards: 0 };
  return { version: 2, unlockedSector: 1, stars: {}, coins: 0, diamonds: STARTING_DIAMONDS, weapons };
}

const num = (v: unknown, min: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.floor(v)) : fallback;

/** Turn anything (old saves, junk, partial data) into a valid save. */
export function parseSave(raw: unknown): SaveData {
  const s = defaultSave();
  if (!raw || typeof raw !== 'object') return s;
  const o = raw as Record<string, unknown>;
  if (o.version === 2) {
    s.unlockedSector = Math.min(SECTOR_COUNT, num(o.unlockedSector, 1, 1));
    s.coins = num(o.coins, 0, 0);
    s.diamonds = num(o.diamonds, 0, STARTING_DIAMONDS);
    if (o.stars && typeof o.stars === 'object') {
      for (const [k, v] of Object.entries(o.stars as Record<string, unknown>)) {
        const n = num(v, 0, 0);
        const sector = Number(k);
        if (n > 0 && Number.isInteger(sector) && sector >= 1 && sector <= SECTOR_COUNT) s.stars[k] = Math.min(3, n);
      }
    }
    if (o.weapons && typeof o.weapons === 'object') {
      const w = o.weapons as Record<string, unknown>;
      for (const key of WEAPON_KEYS) {
        const e = w[key] as Record<string, unknown> | undefined;
        if (!e || typeof e !== 'object') continue;
        s.weapons[key] = { level: Math.min(10, num(e.level, 0, s.weapons[key].level)), cards: num(e.cards, 0, 0) };
      }
    }
  } else {
    // v1 only tracked the sector you were on.
    s.unlockedSector = Math.min(SECTOR_COUNT, Math.max(num(o.sector, 1, 1), num(o.bestSector, 1, 1)));
  }
  refreshUnlocks(s);
  return s;
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
    return parseSave(raw ? JSON.parse(raw) : null);
  } catch {
    return defaultSave();
  }
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Private mode / storage blocked: progress just won't persist.
  }
}

/** Wipe all progress (sectors, stars, currencies, weapons). Settings are kept. */
export function resetProgress(): SaveData {
  const fresh = defaultSave();
  writeSave(fresh);
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // ignore
  }
  return fresh;
}

// ---------------------------------------------------------------------------
// Progression rules

export function isUnlocked(s: SaveData, key: WeaponKey): boolean {
  return s.weapons[key].level > 0;
}

/** Permanent level of every weapon (0 = locked), for building a run. */
export function permLevels(s: SaveData): Record<WeaponKey, number> {
  return Object.fromEntries(WEAPON_KEYS.map((k) => [k, s.weapons[k].level])) as Record<WeaponKey, number>;
}

export function unlockedWeapons(s: SaveData): WeaponKey[] {
  return WEAPON_KEYS.filter((k) => isUnlocked(s, k));
}

/** Unlock any weapon whose requirement is now met. Returns the newly unlocked ones. */
export function refreshUnlocks(s: SaveData): WeaponKey[] {
  const fresh: WeaponKey[] = [];
  for (const a of ARMORY) {
    if (s.weapons[a.key].level > 0 || !a.unlock) continue;
    if (s.weapons[a.unlock.weapon].level >= a.unlock.level) {
      s.weapons[a.key].level = 1;
      fresh.push(a.key);
    }
  }
  return fresh;
}

export function canUpgrade(s: SaveData, key: WeaponKey): boolean {
  const w = s.weapons[key];
  const cost = upgradeCost(w.level);
  return !!cost && w.cards >= cost.cards && s.coins >= cost.coins;
}

/** Spend cards + coins to raise a weapon one level. Returns newly unlocked weapons, or null if not allowed. */
export function upgradeWeapon(s: SaveData, key: WeaponKey): WeaponKey[] | null {
  if (!canUpgrade(s, key)) return null;
  const w = s.weapons[key];
  const cost = upgradeCost(w.level)!;
  w.cards -= cost.cards;
  s.coins -= cost.coins;
  w.level++;
  return refreshUnlocks(s);
}

export function anyUpgradeReady(s: SaveData): boolean {
  return WEAPON_KEYS.some((k) => canUpgrade(s, k));
}

export function applyReward(s: SaveData, r: Reward): void {
  s.coins += r.coins;
  s.diamonds += r.diamonds;
  for (const [k, n] of Object.entries(r.cards) as [WeaponKey, number][]) s.weapons[k].cards += n;
}

/** Record a finished sector. Returns how many stars were new. */
export function recordClear(s: SaveData, sector: number, stars: number): number {
  const prev = s.stars[sector] ?? 0;
  if (stars > prev) s.stars[sector] = stars;
  s.unlockedSector = Math.min(SECTOR_COUNT, Math.max(s.unlockedSector, sector + 1));
  return Math.max(0, stars - prev);
}

export function totalStars(s: SaveData): number {
  return Object.values(s.stars).reduce((a, b) => a + b, 0);
}

/** Every sector, including the final boss, has been cleared. */
export function campaignComplete(s: SaveData): boolean {
  return (s.stars[SECTOR_COUNT] ?? 0) > 0;
}

/**
 * The sector the menu's LAUNCH button plays: the newest one, or once the
 * campaign is beaten, the first sector still missing a star.
 */
export function nextSector(s: SaveData): number {
  if (!campaignComplete(s)) return s.unlockedSector;
  for (let k = 1; k <= SECTOR_COUNT; k++) if ((s.stars[k] ?? 0) < 3) return k;
  return SECTOR_COUNT;
}

/** Text for a locked weapon's requirement, e.g. "Blaster LV 3". */
export function unlockText(key: WeaponKey): string {
  const u = armory(key).unlock;
  return u ? `${armory(u.weapon).name} LV ${u.level}` : '';
}
