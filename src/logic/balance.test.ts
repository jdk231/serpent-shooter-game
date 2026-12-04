import { describe, expect, it } from 'vitest';
import { WEAPON_KEYS } from './economy';
import { SPORES_FROM, levelConfig } from './levels';
import { seeded } from './rng';
import { RAGE, SURGE, Temper, type TemperEvent } from './twists';
import {
  PIERCE_FALLOFF,
  SPLIT_BONUS,
  UPGRADES,
  WEAPON_IDS,
  applyOffer,
  basePerm,
  blasterStats,
  estimatePower,
  newBuild,
  rollHand,
  type Build,
  type Rarity,
} from './upgrades';

const def = (id: string) => UPGRADES.find((d) => d.id === id)!;
const gain = (id: string, r: Rarity) => {
  const b = newBuild();
  applyOffer(b, { def: def(id), rarity: r });
  return estimatePower(b) / estimatePower(newBuild()) - 1;
};

/**
 * A full run: six cargo picks, always taking the strongest card offered.
 * Returns the build's power over the run, weighted by time (weaker stretches
 * take longer to chew through), and at the end.
 */
function simulateRun(seed: number, permLevel = 1) {
  const rng = seeded(seed);
  const perm = basePerm();
  for (const k of WEAPON_KEYS) perm[k] = permLevel;
  const b = newBuild(perm);
  const powers = [estimatePower(b)];
  for (let i = 0; i < 6; i++) {
    let best: { p: number; b: Build } | null = null;
    for (const o of rollHand(b, rng)) {
      const c = structuredClone(b);
      applyOffer(c, o);
      const p = estimatePower(c);
      if (!best || p > best.p) best = { p, b: c };
    }
    Object.assign(b, best!.b);
    powers.push(best!.p);
  }
  return { average: powers.length / powers.reduce((s, p) => s + 1 / p, 0), final: powers[powers.length - 1] };
}

function averageRun(permLevel: number) {
  let sum = 0;
  const N = 400;
  for (let s = 1; s <= N; s++) sum += simulateRun(s, permLevel).average;
  return sum / N;
}

describe('card balance', () => {
  it('Split Barrel shares a volley’s damage instead of multiplying it', () => {
    const one = blasterStats(newBuild());
    const b = newBuild();
    applyOffer(b, { def: def('split'), rarity: 'epic' });
    const three = blasterStats(b);
    expect(three.shots).toBe(3);
    expect(three.damage).toBeLessThan(one.damage);
    expect((three.damage * three.shots) / one.damage).toBeCloseTo(1 + 2 * SPLIT_BONUS);
  });

  it('piercing shots lose damage on every segment they pass', () => {
    expect(PIERCE_FALLOFF).toBeLessThan(1);
  });

  it('no single card is a game-winner on its own', () => {
    for (const d of UPGRADES) {
      for (const r of d.rarities) {
        const g = gain(d.id, r);
        expect(g, `${d.id} ${r}`).toBeLessThan(0.65);
        if (r === 'common') expect(g, `${d.id} common`).toBeLessThan(0.25);
      }
    }
  });

  it('every weapon is worth picking up, and none dwarfs the rest at level 1', () => {
    for (const id of WEAPON_IDS) {
      const b = newBuild();
      b.weapons[id] = 1;
      const g = estimatePower(b) / estimatePower(newBuild()) - 1;
      expect(g, id).toBeGreaterThan(0.1);
      expect(g, id).toBeLessThan(0.55);
    }
  });

  it('there are weapons at every rarity', () => {
    const rarities = new Set(UPGRADES.filter((d) => d.weapon).flatMap((d) => d.rarities));
    expect([...rarities].sort()).toEqual(['common', 'epic', 'legendary', 'rare']);
  });
});

describe('difficulty vs. power', () => {
  const fresh = averageRun(1);

  it('a good run without hangar upgrades is about 1.4–2× the starting blaster', () => {
    expect(fresh).toBeGreaterThan(1.4);
    expect(fresh).toBeLessThan(2);
  });

  it('early sectors are beatable without upgrades, then the curve catches up', () => {
    expect(levelConfig(1).pressure).toBeLessThan(fresh * 0.85);
    // By sector 8 a fresh ship is outgunned: time to visit the hangar.
    expect(levelConfig(8).pressure).toBeGreaterThan(fresh);
  });

  it('the late game needs serious hangar upgrades, but max upgrades can win it', () => {
    expect(levelConfig(30).pressure).toBeGreaterThan(averageRun(4));
    expect(levelConfig(30).pressure).toBeLessThan(averageRun(10));
  });
});

describe('twists', () => {
  it('serpents hold their fire until sector 9; the early sectors use surges and rage instead', () => {
    for (let s = 1; s <= 30; s++) expect(levelConfig(s).spores).toBe(s >= SPORES_FROM);
    const early = [2, 4, 5, 6, 7, 8].map((s) => levelConfig(s).twists.length);
    for (const n of early) expect(n).toBeGreaterThan(0);
    expect(levelConfig(1).twists).toEqual([]);
  });

  it('a surge is announced, then lunges', () => {
    const t = new Temper(['surge']);
    const events: TemperEvent[] = [];
    let mult = 1;
    for (let time = 0; time < SURGE.first + 0.1; time += 0.05) mult = t.update(0.05, 1, events);
    expect(events).toEqual(['warn', 'surge']);
    expect(mult).toBe(SURGE.speed);
    for (let time = 0; time < SURGE.duration + 0.1; time += 0.05) mult = t.update(0.05, 1);
    expect(mult).toBe(1);
  });

  it('rage kicks in at half health and again near the end', () => {
    const t = new Temper(['enrage']);
    const events: TemperEvent[] = [];
    expect(t.update(0.1, 0.8, events)).toBe(1);
    expect(t.update(0.1, 0.45, events)).toBe(RAGE[0].speed);
    expect(t.update(0.1, 0.2, events)).toBe(RAGE[1].speed);
    expect(events).toEqual(['rage1', 'rage2']);
  });

  it('does nothing without twists', () => {
    const t = new Temper([]);
    for (let i = 0; i < 400; i++) expect(t.update(0.05, 0.1)).toBe(1);
  });
});
