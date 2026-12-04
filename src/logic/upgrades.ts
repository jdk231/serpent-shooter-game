import { BASE_DPS, BLASTER_BASE_DAMAGE, BLASTER_BASE_INTERVAL, CRIT_MULT, WEAPON_MAX_LEVEL } from './balance';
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

/** Special weapons picked up during a run (everything but the blaster). */
export type WeaponId = Exclude<WeaponKey, 'blaster'>;
export const WEAPON_IDS: readonly WeaponId[] = WEAPON_KEYS.filter((k): k is WeaponId => k !== 'blaster');

export interface Build {
  damageMult: number;
  fireRateMult: number;
  shots: number;
  pierce: number;
  critChance: number;
  /** Fraction the serpent is slowed by. */
  slow: number;
  /** Weapon levels; 0 = not picked up yet. */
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
    weapons: Object.fromEntries(WEAPON_IDS.map((k) => [k, 0])) as Record<WeaponId, number>,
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

export const MAX_SHOTS = 5;
export const MAX_PIERCE = 3;
export const MAX_CRIT = 0.5;
export const MAX_SLOW = 0.35;
/** Each extra Split Barrel shot adds this much to a volley's total damage (shots share it). */
export const SPLIT_BONUS = 0.3;
/** A piercing shot keeps this fraction of its damage for each segment it passes through. */
export const PIERCE_FALLOFF = 0.5;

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
    { common: 0.08, rare: 0.15, epic: 0.25, legendary: 0.4 },
    (a) => `+${pct(a)} damage for every weapon.`,
    (b, a) => (b.damageMult += a),
  ),
  statCard(
    'rapid',
    'Rapid Cycler',
    { common: 0.06, rare: 0.12, epic: 0.2 },
    (a) => `+${pct(a)} blaster fire rate.`,
    (b, a) => (b.fireRateMult += a),
  ),
  statCard(
    'split',
    'Split Barrel',
    { rare: 1, epic: 2 },
    (a) =>
      `+${a} blaster shot${a > 1 ? 's' : ''} in a spread. Shots share the damage: +${pct(SPLIT_BONUS * a)} total, spread wider.`,
    (b, a) => (b.shots = Math.min(MAX_SHOTS, b.shots + a)),
    (b) => b.shots < MAX_SHOTS,
  ),
  statCard(
    'phase',
    'Phase Rounds',
    { rare: 1, epic: 2 },
    (a) => `Blaster shots pass through ${a} more segment${a > 1 ? 's' : ''}, losing half their damage each time.`,
    (b, a) => (b.pierce = Math.min(MAX_PIERCE, b.pierce + a)),
    (b) => b.pierce < MAX_PIERCE,
  ),
  statCard(
    'crit',
    'Crit Matrix',
    { common: 0.05, rare: 0.1, epic: 0.16 },
    (a) => `+${pct(a)} critical hit chance. Crits deal ${CRIT_MULT}× damage.`,
    (b, a) => (b.critChance = Math.min(MAX_CRIT, b.critChance + a)),
    (b) => b.critChance < MAX_CRIT,
  ),
  statCard(
    'cryo',
    'Cryo Field',
    { common: 0.05, rare: 0.08, epic: 0.12 },
    (a) => `The serpent moves ${pct(a)} slower.`,
    (b, a) => (b.slow = Math.min(MAX_SLOW, b.slow + a)),
    (b) => b.slow < MAX_SLOW,
  ),

  // --- Weapons: first pick unlocks, later picks level up -------------------
  weaponCard(
    'wings',
    'Wing Cannons',
    { common: 1, rare: 2 },
    'NEW WEAPON: twin wing guns fire straight up alongside your blaster.',
    'Faster, harder-hitting wing shots.',
  ),
  weaponCard(
    'laser',
    'Ricochet Laser',
    { rare: 1, epic: 2 },
    'NEW WEAPON: fires a laser that ricochets between segments.',
    'More laser damage, fires faster, extra ricochet every other level.',
  ),
  weaponCard(
    'drones',
    'Swarm Drones',
    { rare: 1, epic: 2 },
    'NEW WEAPON: a drone orbits your ship and launches homing missiles.',
    'More missile damage, an extra drone every other level.',
  ),
  weaponCard(
    'mortar',
    'Flak Mortar',
    { rare: 1, epic: 2 },
    'NEW WEAPON: lobs flak shells at the segment closest to your line.',
    'Bigger shells, fired more often.',
  ),
  weaponCard(
    'arc',
    'Arc Coil',
    { rare: 1, epic: 2 },
    'NEW WEAPON: blaster hits can arc lightning down the serpent’s body.',
    'Higher arc chance, an extra chain jump every other level.',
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
  weaponCard(
    'rail',
    'Rail Driver',
    { epic: 1, legendary: 2 },
    'NEW WEAPON: charges a slug that tears through every segment in a line.',
    'Harder-hitting slugs, faster charge.',
  ),
  weaponCard(
    'starfall',
    'Starfall',
    { legendary: 1 },
    'NEW WEAPON: meteors rain down on the serpent.',
    'More meteors, more often.',
  ),

  // --- Legendary one-offs -------------------------------------------------
  {
    id: 'overclock',
    name: 'Overclock Core',
    rarities: ['legendary'],
    max: 1,
    describe: () => '+30% damage for every weapon and +15% blaster fire rate.',
    apply: (b) => {
      b.damageMult += 0.3;
      b.fireRateMult += 0.15;
    },
  },
  {
    id: 'chrono',
    name: 'Chrono Fracture',
    rarities: ['legendary'],
    max: 1,
    describe: () => 'Rips the serpent back along its path and slows it 15% for good.',
    apply: (b) => {
      b.slow = Math.min(MAX_SLOW, b.slow + 0.15);
      b.pendingKnockback += 400;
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

export const WEAPON_NAMES: Record<WeaponId, string> = {
  wings: 'Wing Cannons',
  laser: 'Ricochet Laser',
  drones: 'Swarm Drones',
  mortar: 'Flak Mortar',
  arc: 'Arc Coil',
  singularity: 'Singularity',
  lance: 'Nova Lance',
  rail: 'Rail Driver',
  starfall: 'Starfall',
};

/** Short lines describing what this run's upgrades add up to (for the pause menu). */
export function buildSummary(b: Build): string[] {
  const lines: string[] = [];
  for (const id of WEAPON_IDS) {
    if (b.weapons[id] > 0) lines.push(`${WEAPON_NAMES[id]} LV ${b.weapons[id]}`);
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
const lvlScale = (level: number, perLevel: number) => 1 + perLevel * (level - 1);
const B = BLASTER_BASE_DAMAGE;

export function blasterStats(b: Build) {
  return {
    /** Damage of each shot in a volley (Split Barrel shots share the volley's damage). */
    damage: (B * dmg(b, 'blaster') * (1 + SPLIT_BONUS * (b.shots - 1))) / b.shots,
    interval: BLASTER_BASE_INTERVAL / (b.fireRateMult * permFireRate(b.perm.blaster)),
    shots: b.shots,
    pierce: b.pierce,
    pierceFalloff: PIERCE_FALLOFF,
    crit: b.critChance,
  };
}

export function wingStats(b: Build) {
  const L = b.weapons.wings;
  if (!L) return null;
  return {
    interval: 0.5 - 0.04 * (L - 1),
    damage: 0.6 * B * lvlScale(L, 0.2) * dmg(b, 'wings'),
    offset: 70,
  };
}

export function laserStats(b: Build) {
  const L = b.weapons.laser;
  if (!L) return null;
  return {
    interval: 1.6 - 0.1 * (L - 1),
    targets: 2 + Math.floor(L / 2),
    damage: 1.6 * B * lvlScale(L, 0.15) * dmg(b, 'laser'),
    range: 420,
  };
}

export function droneStats(b: Build) {
  const L = b.weapons.drones;
  if (!L) return null;
  return {
    count: 1 + Math.floor(L / 2),
    interval: 1.6,
    damage: 2 * B * lvlScale(L, 0.15) * dmg(b, 'drones'),
    splashRadius: 80,
    splashFraction: 0.4,
  };
}

export function mortarStats(b: Build) {
  const L = b.weapons.mortar;
  if (!L) return null;
  return {
    interval: 2.2 - 0.2 * (L - 1),
    damage: 3 * B * lvlScale(L, 0.2) * dmg(b, 'mortar'),
    radius: 110,
    splashFraction: 0.5,
  };
}

export function arcStats(b: Build) {
  const L = b.weapons.arc;
  if (!L) return null;
  return {
    chance: 0.1 + 0.03 * (L - 1),
    jumps: 2 + Math.floor(L / 2),
    /** Each jump deals this fraction of the hit that triggered it. */
    fraction: 0.8 * lvlScale(L, 0.05) * permDamage(b.perm.arc),
  };
}

export function singularityStats(b: Build) {
  const L = b.weapons.singularity;
  if (!L) return null;
  return {
    interval: 10 - 0.75 * (L - 1),
    duration: 2 + 0.3 * L,
    radius: 100 + 15 * L,
    dps: 3 * B * lvlScale(L, 0.2) * dmg(b, 'singularity'),
    /** Serpent speed multiplier while a black hole is active. */
    drag: 0.55,
    push: 40,
  };
}

export function lanceStats(b: Build) {
  const L = b.weapons.lance;
  if (!L) return null;
  return {
    interval: 9 - 0.6 * (L - 1),
    duration: 1.2 + 0.2 * L,
    width: 50 + 10 * L,
    dps: 7 * B * lvlScale(L, 0.2) * dmg(b, 'lance'),
  };
}

export function railStats(b: Build) {
  const L = b.weapons.rail;
  if (!L) return null;
  return {
    interval: 4 - 0.35 * (L - 1),
    damage: 4 * B * lvlScale(L, 0.25) * dmg(b, 'rail'),
    width: 34,
  };
}

export function starfallStats(b: Build) {
  const L = b.weapons.starfall;
  if (!L) return null;
  return {
    interval: 5 - 0.5 * (L - 1),
    meteors: 2 + Math.floor(L / 2),
    damage: 5 * B * lvlScale(L, 0.2) * dmg(b, 'starfall'),
    radius: 90,
    splashFraction: 0.5,
  };
}

// ---------------------------------------------------------------------------
// Balance model

/**
 * Rough damage output of a build as a multiple of the starting blaster, with
 * slows counted as extra time. Only used to keep cards and weapons in line
 * with each other and with the difficulty curve (see the tests); the numbers
 * for how many segments an attack typically catches are estimates.
 */
export function estimatePower(b: Build): number {
  const bl = blasterStats(b);
  const critFactor = 1 + bl.crit * (CRIT_MULT - 1);
  let pierceFactor = 1;
  for (let k = 1; k <= bl.pierce; k++) pierceFactor += Math.pow(PIERCE_FALLOFF, k) * 0.7;
  const arc = arcStats(b);
  const arcFactor = arc ? 1 + arc.chance * arc.jumps * arc.fraction : 1;
  let dps = ((bl.damage * bl.shots) / bl.interval) * critFactor * pierceFactor * arcFactor;

  const w = wingStats(b);
  if (w) dps += ((2 * w.damage) / w.interval) * 0.75;
  const l = laserStats(b);
  if (l) dps += (l.damage * l.targets) / l.interval;
  const d = droneStats(b);
  if (d) dps += (d.count * d.damage * (1 + d.splashFraction * 1.5)) / d.interval;
  const m = mortarStats(b);
  if (m) dps += (m.damage * (1 + m.splashFraction * 2)) / m.interval;
  const s = singularityStats(b);
  if (s) dps += s.dps * Math.min(1, s.duration / s.interval) * 3;
  const n = lanceStats(b);
  if (n) dps += n.dps * (n.duration / n.interval) * 2;
  const r = railStats(b);
  if (r) dps += (r.damage * 3) / r.interval;
  const f = starfallStats(b);
  if (f) dps += (f.meteors * f.damage * (1 + f.splashFraction * 1.5)) / f.interval;

  let slow = b.slow;
  if (s) slow = 1 - (1 - slow) * (1 - (1 - s.drag) * Math.min(1, s.duration / s.interval));
  return dps / BASE_DPS / (1 - slow);
}
