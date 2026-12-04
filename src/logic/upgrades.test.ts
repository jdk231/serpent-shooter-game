import { describe, expect, it } from 'vitest';
import { BASE_DPS, HIT_RATE } from './balance';
import { hpBudget, levelConfig } from './levels';
import { seeded } from './rng';
import { segmentKinds } from './worm';
import {
  MAX_CRIT,
  MAX_PIERCE,
  MAX_SHOTS,
  MAX_SLOW,
  RARITY_INFO,
  UPGRADES,
  WEAPON_IDS,
  applyOffer,
  basePerm,
  blasterStats,
  canTake,
  newBuild,
  rollHand,
  rollRarity,
  type Rarity,
} from './upgrades';

const def = (id: string) => UPGRADES.find((d) => d.id === id)!;

describe('rarity', () => {
  it('rolls rarities close to their weights', () => {
    const rng = seeded(1);
    const counts: Record<Rarity, number> = { common: 0, rare: 0, epic: 0, legendary: 0 };
    const N = 50_000;
    for (let i = 0; i < N; i++) counts[rollRarity(rng)]++;
    for (const r of Object.keys(counts) as Rarity[]) {
      expect(counts[r] / N).toBeCloseTo(RARITY_INFO[r].weight / 100, 1);
    }
  });

  it('every card exists at one or more rarities and has an icon-friendly id', () => {
    for (const d of UPGRADES) {
      expect(d.rarities.length).toBeGreaterThan(0);
      expect(d.id).toMatch(/^[a-z]+$/);
    }
  });

  it('higher rarity gives a bigger stat boost', () => {
    const amounts = (['common', 'rare', 'epic', 'legendary'] as const).map((r) => {
      const b = newBuild();
      applyOffer(b, { def: def('plasma'), rarity: r });
      return b.damageMult;
    });
    for (let i = 1; i < amounts.length; i++) expect(amounts[i]).toBeGreaterThan(amounts[i - 1]);
  });
});

describe('rollHand', () => {
  it('deals three different cards', () => {
    const rng = seeded(7);
    for (let i = 0; i < 500; i++) {
      const hand = rollHand(newBuild(), rng);
      expect(hand).toHaveLength(3);
      expect(new Set(hand.map((o) => o.def.id)).size).toBe(3);
      for (const o of hand) expect(o.def.rarities).toContain(o.rarity);
    }
  });

  it('never offers maxed-out cards', () => {
    const b = newBuild();
    b.shots = MAX_SHOTS;
    b.pierce = MAX_PIERCE;
    b.critChance = MAX_CRIT;
    b.slow = MAX_SLOW;
    for (const id of WEAPON_IDS) b.weapons[id] = 5;
    b.taken = { overclock: 1, chrono: 1 };
    const rng = seeded(3);
    for (let i = 0; i < 300; i++) {
      for (const o of rollHand(b, rng)) expect(canTake(o.def, b)).toBe(true);
    }
  });

  it('still deals something when almost everything is maxed', () => {
    const b = newBuild();
    b.shots = MAX_SHOTS;
    b.pierce = MAX_PIERCE;
    b.critChance = MAX_CRIT;
    b.slow = MAX_SLOW;
    for (const id of WEAPON_IDS) b.weapons[id] = 5;
    b.taken = { overclock: 1, chrono: 1 };
    // Only Plasma Cells and Rapid Cycler remain.
    const hand = rollHand(b, seeded(11));
    expect(hand.map((o) => o.def.id).sort()).toEqual(['plasma', 'rapid']);
  });
});

describe('weapon cards', () => {
  it('first pick unlocks, later picks level up to the cap', () => {
    const b = newBuild();
    expect(def('laser').describe(b, 'rare')).toMatch(/NEW WEAPON/);
    applyOffer(b, { def: def('laser'), rarity: 'rare' });
    expect(b.weapons.laser).toBe(1);
    expect(def('laser').describe(b, 'epic')).toMatch(/\+2 levels/);
    applyOffer(b, { def: def('laser'), rarity: 'epic' });
    applyOffer(b, { def: def('laser'), rarity: 'epic' });
    expect(b.weapons.laser).toBe(5);
    expect(canTake(def('laser'), b)).toBe(false);
  });

  it('Chrono Fracture queues a push-back and can only be taken once', () => {
    const b = newBuild();
    applyOffer(b, { def: def('chrono'), rarity: 'legendary' });
    expect(b.pendingKnockback).toBeGreaterThan(0);
    expect(b.slow).toBeCloseTo(0.15);
    expect(canTake(def('chrono'), b)).toBe(false);
  });

  it('blaster stats reflect upgrades', () => {
    const b = newBuild();
    const before = blasterStats(b);
    applyOffer(b, { def: def('rapid'), rarity: 'rare' });
    applyOffer(b, { def: def('split'), rarity: 'epic' });
    const after = blasterStats(b);
    expect(after.interval).toBeLessThan(before.interval);
    expect(after.shots).toBe(3);
  });
});

describe('hpBudget', () => {
  for (const sector of [1, 4, 5]) {
    it(`sizes sector ${sector}'s serpent so its total HP matches the pressure target`, () => {
      const level = levelConfig(sector);
      const { segmentHp, headHp } = hpBudget(level);
      const kinds = segmentKinds(level.segments, level.chestEvery, level.serpent.armorEvery);
      const factor = { body: 1, chest: 1.5, armor: level.serpent.armorFactor };
      const total = kinds.reduce((sum, k) => sum + factor[k] * segmentHp, 0) + headHp;
      const target = level.pressure * level.breachTime * BASE_DPS * HIT_RATE;
      expect(total / target).toBeCloseTo(1, 1);
    });
  }
});

describe('permanent levels', () => {
  it('boost weapon damage and blaster fire rate', () => {
    const base = blasterStats(newBuild());
    const strong = blasterStats(newBuild({ ...basePerm(), blaster: 5 }));
    expect(strong.damage / base.damage).toBeCloseTo(1.48);
    expect(strong.interval).toBeLessThan(base.interval);
  });

  it('never offers cards for weapons that are still locked in the hangar', () => {
    const locked = ['mortar', 'arc', 'singularity', 'lance', 'rail', 'starfall'] as const;
    const b = newBuild({ ...basePerm(), ...Object.fromEntries(locked.map((k) => [k, 0])) });
    const rng = seeded(9);
    for (let i = 0; i < 500; i++) {
      for (const o of rollHand(b, rng)) expect(locked as readonly string[]).not.toContain(o.def.id);
    }
  });
});
