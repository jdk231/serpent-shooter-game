/** Core numbers the difficulty curve and upgrades are built around. */

/** Damage of one blaster shot before upgrades. */
export const BLASTER_BASE_DAMAGE = 10;
/** Seconds between blaster volleys before upgrades. */
export const BLASTER_BASE_INTERVAL = 0.11;
export const BASE_DPS = BLASTER_BASE_DAMAGE / BLASTER_BASE_INTERVAL;

/** Fraction of shots assumed to land when sizing serpent HP. */
export const HIT_RATE = 0.85;
/** Head HP as a multiple of a body segment's HP. */
export const HEAD_HP_FACTOR = 10;
/** Cargo pod HP as a multiple of a body segment's HP. */
export const CHEST_HP_FACTOR = 1.5;
/** Roughly how many cargo pods (upgrade picks) each sector offers. */
export const CHESTS_PER_SECTOR = 6;

export const CRIT_MULT = 2.5;
export const REROLLS_PER_SECTOR = 1;
export const HULL_MAX = 3;
export const WEAPON_MAX_LEVEL = 5;
