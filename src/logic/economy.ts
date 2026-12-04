import { randInt, weighted, type Rng } from './rng';

// ---------------------------------------------------------------------------
// The armoury: every weapon you can permanently upgrade

export type WeaponKey =
  | 'blaster'
  | 'wings'
  | 'laser'
  | 'drones'
  | 'mortar'
  | 'arc'
  | 'singularity'
  | 'lance'
  | 'rail'
  | 'starfall';
export type WeaponRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface ArmoryEntry {
  key: WeaponKey;
  name: string;
  rarity: WeaponRarity;
  blurb: string;
  /** null = unlocked from the start. */
  unlock: { weapon: WeaponKey; level: number } | null;
}

export const ARMORY: readonly ArmoryEntry[] = [
  { key: 'blaster', name: 'Blaster', rarity: 'common', blurb: 'Your main gun. Always firing.', unlock: null },
  { key: 'wings', name: 'Wing Cannons', rarity: 'common', blurb: 'Twin side guns that fire straight up.', unlock: null },
  { key: 'laser', name: 'Ricochet Laser', rarity: 'rare', blurb: 'Bounces between segments.', unlock: null },
  { key: 'drones', name: 'Swarm Drones', rarity: 'rare', blurb: 'Homing missiles with splash.', unlock: null },
  { key: 'mortar', name: 'Flak Mortar', rarity: 'rare', blurb: 'Shells the serpent’s front line.', unlock: { weapon: 'wings', level: 3 } },
  { key: 'arc', name: 'Arc Coil', rarity: 'rare', blurb: 'Chains lightning down the body.', unlock: { weapon: 'blaster', level: 3 } },
  {
    key: 'singularity',
    name: 'Singularity',
    rarity: 'epic',
    blurb: 'Black holes that shred and hold back.',
    unlock: { weapon: 'laser', level: 4 },
  },
  { key: 'lance', name: 'Nova Lance', rarity: 'epic', blurb: 'A beam that pierces everything.', unlock: { weapon: 'drones', level: 4 } },
  { key: 'rail', name: 'Rail Driver', rarity: 'epic', blurb: 'Charged slugs that punch a line through it.', unlock: { weapon: 'mortar', level: 4 } },
  {
    key: 'starfall',
    name: 'Starfall',
    rarity: 'legendary',
    blurb: 'Calls down meteors on the serpent.',
    unlock: { weapon: 'lance', level: 5 },
  },
];

export const WEAPON_KEYS: readonly WeaponKey[] = ARMORY.map((a) => a.key);

export function armory(key: WeaponKey): ArmoryEntry {
  return ARMORY.find((a) => a.key === key)!;
}

export const WEAPON_RARITY_INFO: Record<WeaponRarity, { label: string; color: number; css: string; dropWeight: number }> = {
  common: { label: 'COMMON', color: 0x9fb3d9, css: '#b9c8ea', dropWeight: 50 },
  rare: { label: 'RARE', color: 0x4fd8ff, css: '#7fe6ff', dropWeight: 30 },
  epic: { label: 'EPIC', color: 0xc85cff, css: '#dc9bff', dropWeight: 14 },
  legendary: { label: 'LEGENDARY', color: 0xffc93c, css: '#ffd75a', dropWeight: 6 },
};

// ---------------------------------------------------------------------------
// Permanent levels

export const PERM_MAX_LEVEL = 10;

/** Cards and coins to go from level L to L+1, indexed by L. */
const CARD_COST = [0, 5, 10, 18, 30, 45, 65, 90, 120, 160];
const COIN_COST = [0, 60, 150, 300, 520, 820, 1250, 1800, 2600, 3600];

export function upgradeCost(level: number): { cards: number; coins: number } | null {
  if (level < 1 || level >= PERM_MAX_LEVEL) return null;
  return { cards: CARD_COST[level], coins: COIN_COST[level] };
}

/** Damage multiplier from a weapon's permanent level (0 or 1 = none). */
export function permDamage(level: number): number {
  return 1 + 0.12 * Math.max(0, level - 1);
}

/** The blaster also fires a little faster per level. */
export function permFireRate(level: number): number {
  return 1 + 0.03 * Math.max(0, level - 1);
}

// ---------------------------------------------------------------------------
// Rewards

export type Cards = Partial<Record<WeaponKey, number>>;

export interface Reward {
  coins: number;
  diamonds: number;
  cards: Cards;
}

export function emptyReward(): Reward {
  return { coins: 0, diamonds: 0, cards: {} };
}

function addCards(cards: Cards, key: WeaponKey, n: number): void {
  cards[key] = (cards[key] ?? 0) + n;
}

function dropWeapon(rng: Rng, unlocked: readonly WeaponKey[], minRarity?: WeaponRarity): WeaponKey {
  const order: WeaponRarity[] = ['common', 'rare', 'epic', 'legendary'];
  let pool = unlocked;
  if (minRarity) {
    const filtered = unlocked.filter((k) => order.indexOf(armory(k).rarity) >= order.indexOf(minRarity));
    if (filtered.length) pool = filtered;
  }
  if (!pool.length) return 'blaster';
  return weighted(rng, pool, (k) => WEAPON_RARITY_INFO[armory(k).rarity].dropWeight);
}

export interface SectorRewardInput {
  sector: number;
  win: boolean;
  stars: number;
  /** Stars earned for the first time on this run (bonus diamonds). */
  newStars: number;
  firstClear: boolean;
  boss: boolean;
  /** Fraction of the serpent destroyed, for consolation rewards on a loss. */
  destroyed: number;
  unlocked: readonly WeaponKey[];
  /** Difficulty coin multiplier (1 = medium). */
  coinMult?: number;
}

/** Random end-of-sector payout: coins, diamonds and weapon cards. */
export function sectorReward(i: SectorRewardInput, rng: Rng = Math.random): Reward {
  const r = emptyReward();
  const base = 30 + 10 * i.sector;
  const spread = () => 0.85 + rng() * 0.3;

  if (!i.win) {
    r.coins = Math.round(base * 0.35 * i.destroyed * (i.coinMult ?? 1) * spread());
    if (i.destroyed >= 0.5) addCards(r.cards, dropWeapon(rng, i.unlocked), randInt(rng, 1, 2));
    return r;
  }

  r.coins = Math.round(base * (1 + 0.3 * (i.stars - 1)) * (i.firstClear ? 1.5 : 1) * (i.boss ? 1.5 : 1) * (i.coinMult ?? 1) * spread());
  r.diamonds = i.newStars * 3 + (i.firstClear ? randInt(rng, 4, 8) + (i.boss ? 10 : 0) : rng() < 0.35 ? randInt(rng, 1, 3) : 0);

  const drops = 2 + i.stars + (i.boss ? 2 : 0);
  const maxStack = 2 + Math.floor(i.sector / 4);
  for (let k = 0; k < drops; k++) addCards(r.cards, dropWeapon(rng, i.unlocked), randInt(rng, 1, maxStack));
  return r;
}

// ---------------------------------------------------------------------------
// Loot crates (bought with diamonds)

export interface CrateDef {
  id: string;
  name: string;
  cost: number;
  drops: number;
  cardsPerDrop: [number, number];
  coins: [number, number];
  /** At least one drop is a weapon of this rarity or better (if you own one). */
  guarantee: WeaponRarity;
  color: number;
}

export const CRATES: readonly CrateDef[] = [
  { id: 'cargo', name: 'Cargo Crate', cost: 20, drops: 3, cardsPerDrop: [3, 6], coins: [60, 150], guarantee: 'common', color: 0x4fd8ff },
  { id: 'nebula', name: 'Nebula Vault', cost: 60, drops: 4, cardsPerDrop: [6, 12], coins: [150, 350], guarantee: 'rare', color: 0xc85cff },
  { id: 'quasar', name: 'Quasar Cache', cost: 150, drops: 5, cardsPerDrop: [12, 24], coins: [400, 800], guarantee: 'epic', color: 0xffc93c },
];

export function openCrate(crate: CrateDef, unlocked: readonly WeaponKey[], rng: Rng = Math.random): Reward {
  const r = emptyReward();
  r.coins = randInt(rng, crate.coins[0], crate.coins[1]);
  for (let k = 0; k < crate.drops; k++) {
    const key = dropWeapon(rng, unlocked, k === 0 ? crate.guarantee : undefined);
    addCards(r.cards, key, randInt(rng, crate.cardsPerDrop[0], crate.cardsPerDrop[1]));
  }
  return r;
}
