import { BLASTER_BASE_DAMAGE, BLASTER_BASE_INTERVAL, WEAPON_MAX_LEVEL } from './balance';
import { WEAPON_KEYS, permDamage, permFireRate, type WeaponKey } from './economy';

// ---------------------------------------------------------------------------
// Rarity

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export const RARITY_ORDER: readonly Rarity[] = ['common', 'rare', 'epic', 'legendary'];

/** `weight` out of 100: how often a card slot rolls this rarity. */
export const RARITY_INFO: Record<Rarity, { weight: number; label: string; color: number; css: string }> = {
  common: { weight: 60, label: 'COMMON', color: 0x9fb3d9, css: '#b9c8ea' },
  rare: { weight: 28, label: 'RARE', color: 0x4fd8ff, css: '#7fe6ff' },
  epic: { weight: 10, label: 'EPIC', color: 0xc85cff, css: '#dc9bff' },
  legendary: { weight: 2, label: 'LEGENDARY', color: 0xffc93c, css: '#ffd75a' },
};

export function rollRarity(rng: () => number): Rarity {
  const total = RARITY_ORDER.reduce((s, r) => s + RARITY_INFO[r].weight, 0);
  let roll = rng() * total;
  for (const r of RARITY_ORDER) {
    roll -= RARITY_INFO[r].weight;
    if (roll < 0) return r;
  }
  return 'common';
}

// ---------------------------------------------------------------------------
// Build: everything the player has picked up this sector

export type WeaponId = 'laser' | 'drones' | 'arc' | 'singularity' | 'lance';

export interface Build {
  damageMult: number;
  fireRateMult: number;
  shots: number;
  pierce: number;
  critChance: number;
  /** Fraction the serpent is slowed by (0..0.6). */
  slow: number;
  /** Weapon levels; 0 = not unlocked. */
  weapons: Record<WeaponId, number>;
  /** How many times each upgrade was taken. */
  taken: Record<string, number>;
  /** One-off push-back owed to the serpent; the game consumes and zeroes it. */
  pendingKnockback: number;
  /** Permanent (hangar) weapon levels; 0 = locked, so it never shows up as a card. */
  perm: Record<WeaponKey, number>;
}

export type PermLevels = Record<WeaponKey, number>;

/** Every weapon unlocked at permanent level 1. */
export function basePerm(): PermLevels {
  return Object.fromEntries(WEAPON_KEYS.map((k) => [k, 1])) as PermLevels;
}

export function newBuild(perm: PermLevels = basePerm()): Build {
  return {
    perm: { ...perm },
    damageMult: 1,
    fireRateMult: 1,
    shots: 1,
    pierce: 0,
    critChance: 0,
    slow: 0,
    weapons: { laser: 0, drones: 0, arc: 0, singularity: 0, lance: 0 },
    taken: {},
    pendingKnockback: 0,
  };
}

// ---------------------------------------------------------------------------
// Upgrade cards

export interface UpgradeDef {
  id: string;
  name: string;
  rarities: readonly Rarity[];
  /** Max times this card can be taken. */
  max?: number;
  /** Set for weapon cards: the card unlocks or levels this weapon. */
  weapon?: WeaponId;
  /** Weapon cards: how many levels this rarity grants. */
  levelGain?: (r: Rarity) => number;
  available?: (b: Build) => boolean;
  describe: (b: Build, r: Rarity) => string;
  apply: (b: Build, r: Rarity) => void;
}

export interface Offer {
  def: UpgradeDef;
  rarity: Rarity;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const at = <T>(table: Partial<Record<Rarity, T>>, r: Rarity): T => {
  const v = table[r];
  if (v === undefined) throw new Error(`No value for rarity ${r}`);
  return v;
};

const MAX_SHOTS = 7;
const MAX_PIERCE = 4;
const MAX_CRIT = 0.75;
const MAX_SLOW = 0.6;

function statCard<T extends number>(
  id: string,
  name: string,
  table: Partial<Record<Rarity, T>>,
  text: (amount: T) => string,
  apply: (b: Build, amount: T) => void,
  available?: (b: Build) => boolean,
): UpgradeDef {
  return {
    id,
    name,
    rarities: RARITY_ORDER.filter((r) => table[r] !== undefined),
    available,
    describe: (_b, r) => text(at(table, r)),
    apply: (b, r) => apply(b, at(table, r)),
  };
}

function weaponCard(
  id: WeaponId,
  name: string,
  levels: Partial<Record<Rarity, number>>,
  unlockText: string,
  levelText: string,
): UpgradeDef {
  return {
    id,
    name,
    weapon: id,
    levelGain: (r) => at(levels, r),
    rarities: RARITY_ORDER.filter((r) => levels[r] !== undefined),
    available: (b) => b.perm[id] > 0 && b.weapons[id] < WEAPON_MAX_LEVEL,
    describe: (b, r) => {
      const gain = Math.min(at(levels, r), WEAPON_MAX_LEVEL - b.weapons[id]);
      if (b.weapons[id] === 0) return gain > 1 ? `${unlockText} Starts at level ${gain}.` : unlockText;
      return `+${gain} level${gain > 1 ? 's' : ''}: ${levelText}`;
    },
    apply: (b, r) => {
      b.weapons[id] = Math.min(WEAPON_MAX_LEVEL, b.weapons[id] + at(levels, r));
    },
  };
}

export const UPGRADES: readonly UpgradeDef[] = [
  // --- Blaster stats: higher rarity = bigger number -----------------------
  statCard(
    'plasma',
    'Plasma Cells',
    { common: 0.15, rare: 0.3, epic: 0.55, legendary: 1 },
    (a) => `+${pct(a)} damage for every weapon.`,
    (b, a) => (b.damageMult += a),
  ),
  statCard(
    'rapid',
    'Rapid Cycler',
    { common: 0.1, rare: 0.2, epic: 0.35 },
    (a) => `+${pct(a)} blaster fire rate.`,
    (b, a) => (b.fireRateMult += a),
  ),
  statCard(
    'split',
    'Split Barrel',
    { rare: 1, epic: 2 },
    (a) => `+${a} blaster shot${a > 1 ? 's' : ''} per volley, fired in a spread.`,
    (b, a) => (b.shots = Math.min(MAX_SHOTS, b.shots + a)),
    (b) => b.shots < MAX_SHOTS,
  ),
  statCard(
    'phase',
    'Phase Rounds',
    { rare: 1, epic: 2 },
    (a) => `Blaster shots pass through ${a} more segment${a > 1 ? 's' : ''}.`,
    (b, a) => (b.pierce = Math.min(MAX_PIERCE, b.pierce + a)),
    (b) => b.pierce < MAX_PIERCE,
  ),
  statCard(
    'crit',
    'Crit Matrix',
    { common: 0.08, rare: 0.16, epic: 0.28 },
    (a) => `+${pct(a)} critical hit chance. Crits deal 2.5× damage.`,
    (b, a) => (b.critChance = Math.min(MAX_CRIT, b.critChance + a)),
    (b) => b.critChance < MAX_CRIT,
  ),
  statCard(
    'cryo',
    'Cryo Field',
    { common: 0.08, rare: 0.15, epic: 0.25 },
    (a) => `The serpent moves ${pct(a)} slower.`,
    (b, a) => (b.slow = Math.min(MAX_SLOW, b.slow + a)),
    (b) => b.slow < MAX_SLOW,
  ),

  // --- Weapons: first pick unlocks, later picks level up -------------------
  weaponCard(
    'laser',
    'Ricochet Laser',
    { rare: 1, epic: 2 },
    'NEW WEAPON: fires a laser that ricochets between segments.',
    '+1 ricochet, +25% laser damage, fires faster.',
  ),
  weaponCard(
    'drones',
    'Swarm Drones',
    { rare: 1, epic: 2 },
    'NEW WEAPON: two drones orbit your ship and launch homing missiles.',
    '+1 drone (max 4) and +20% missile damage.',
  ),
  weaponCard(
    'arc',
    'Arc Coil',
    { rare: 1, epic: 2 },
    'NEW WEAPON: blaster hits can arc lightning down the serpent’s body.',
    '+6% arc chance and +1 chain jump.',
  ),
  weaponCard(
    'singularity',
    'Singularity',
    { epic: 1, legendary: 2 },
    'NEW WEAPON: launches a mini black hole that shreds and drags back the serpent.',
    'Bigger, longer-lasting black holes, more often.',
  ),
  weaponCard(
    'lance',
    'Nova Lance',
    { epic: 1, legendary: 2 },
    'NEW WEAPON: periodically fires a beam that pierces everything above you.',
    'Wider, longer, stronger beam, more often.',
  ),

  // --- Legendary one-offs -------------------------------------------------
  {
    id: 'overclock',
    name: 'Overclock Core',
    rarities: ['legendary'],
    max: 1,
    describe: () => '+60% damage for every weapon and +30% blaster fire rate.',
    apply: (b) => {
      b.damageMult += 0.6;
      b.fireRateMult += 0.3;
    },
  },
  {
    id: 'chrono',
    name: 'Chrono Fracture',
    rarities: ['legendary'],
    max: 1,
    describe: () => 'Rips the serpent far back along its path and slows it 25% for good.',
    apply: (b) => {
      b.slow = Math.min(MAX_SLOW, b.slow + 0.25);
      b.pendingKnockback += 600;
    },
  },
];

export function canTake(def: UpgradeDef, b: Build): boolean {
  if (def.max !== undefined && (b.taken[def.id] ?? 0) >= def.max) return false;
  return def.available ? def.available(b) : true;
}

/**
 * Deal `size` different cards. Each slot rolls a rarity first, then picks a
 * card that exists at that rarity, so rare cards really are rare.
 */
export function rollHand(b: Build, rng: () => number = Math.random, size = 3): Offer[] {
  const hand: Offer[] = [];
  const used = new Set<string>();
  for (let slot = 0; slot < size; slot++) {
    let offer: Offer | null = null;
    for (let attempt = 0; attempt < 40 && !offer; attempt++) {
      const rarity = rollRarity(rng);
      const pool = UPGRADES.filter((d) => !used.has(d.id) && d.rarities.includes(rarity) && canTake(d, b));
      if (pool.length) offer = { def: pool[Math.floor(rng() * pool.length)], rarity };
    }
    if (!offer) {
      // Everything at the rolled rarities is used up: take anything still open.
      const def = UPGRADES.find((d) => !used.has(d.id) && canTake(d, b));
      if (!def) break;
      offer = { def, rarity: def.rarities[0] };
    }
    used.add(offer.def.id);
    hand.push(offer);
  }
  return hand;
}

export function applyOffer(b: Build, offer: Offer): void {
  offer.def.apply(b, offer.rarity);
  b.taken[offer.def.id] = (b.taken[offer.def.id] ?? 0) + 1;
}

/** Short lines describing what this run's upgrades add up to (for the pause menu). */
export function buildSummary(b: Build): string[] {
  const lines: string[] = [];
  const names: Record<WeaponId, string> = {
    laser: 'Ricochet Laser',
    drones: 'Swarm Drones',
    arc: 'Arc Coil',
    singularity: 'Singularity',
    lance: 'Nova Lance',
  };
  for (const id of Object.keys(names) as WeaponId[]) {
    if (b.weapons[id] > 0) lines.push(`${names[id]} LV ${b.weapons[id]}`);
  }
  if (b.damageMult > 1) lines.push(`Damage +${pct(b.damageMult - 1)}`);
  if (b.fireRateMult > 1) lines.push(`Fire rate +${pct(b.fireRateMult - 1)}`);
  if (b.shots > 1) lines.push(`${b.shots} shots per volley`);
  if (b.pierce > 0) lines.push(`Pierce ${b.pierce}`);
  if (b.critChance > 0) lines.push(`Crit chance ${pct(b.critChance)}`);
  if (b.slow > 0) lines.push(`Serpent slowed ${pct(b.slow)}`);
  return lines;
}

// ---------------------------------------------------------------------------
// Effective weapon stats

/** Combined in-run and permanent damage multiplier for one weapon. */
const dmg = (b: Build, key: WeaponKey) => b.damageMult * permDamage(b.perm[key]);

export function blasterStats(b: Build) {
  return {
    damage: BLASTER_BASE_DAMAGE * dmg(b, 'blaster'),
    interval: BLASTER_BASE_INTERVAL / (b.fireRateMult * permFireRate(b.perm.blaster)),
    shots: b.shots,
    pierce: b.pierce,
    crit: b.critChance,
  };
}

const lvlScale = (level: number, perLevel: number) => 1 + perLevel * (level - 1);

export function laserStats(b: Build) {
  const L = b.weapons.laser;
  if (!L) return null;
  return {
    interval: 1.5 - 0.12 * (L - 1),
    targets: 2 + L,
    damage: 2 * BLASTER_BASE_DAMAGE * lvlScale(L, 0.25) * dmg(b, 'laser'),
    range: 420,
  };
}

export function droneStats(b: Build) {
  const L = b.weapons.drones;
  if (!L) return null;
  return {
    count: Math.min(1 + L, 4),
    interval: 1.4,
    damage: 2.5 * BLASTER_BASE_DAMAGE * lvlScale(L, 0.2) * dmg(b, 'drones'),
    splashRadius: 90,
    splashFraction: 0.5,
  };
}

export function arcStats(b: Build) {
  const L = b.weapons.arc;
  if (!L) return null;
  return {
    chance: 0.12 + 0.06 * (L - 1),
    jumps: 2 + L,
    damage: 1.2 * BLASTER_BASE_DAMAGE * dmg(b, 'arc'),
  };
}

export function singularityStats(b: Build) {
  const L = b.weapons.singularity;
  if (!L) return null;
  return {
    interval: 9 - L,
    duration: 2.5 + 0.5 * L,
    radius: 120 + 20 * L,
    dps: 6 * BLASTER_BASE_DAMAGE * lvlScale(L, 0.3) * dmg(b, 'singularity'),
    /** Serpent speed multiplier while a black hole is active. */
    drag: 0.4,
    push: 60,
  };
}

export function lanceStats(b: Build) {
  const L = b.weapons.lance;
  if (!L) return null;
  return {
    interval: 8 - 0.8 * L,
    duration: 1.2 + 0.3 * L,
    width: 60 + 15 * L,
    dps: 12 * BLASTER_BASE_DAMAGE * lvlScale(L, 0.3) * dmg(b, 'lance'),
  };
}
