import { describe, expect, it } from 'vitest';
import { CRATES, PERM_MAX_LEVEL, openCrate, sectorReward, upgradeCost, type SectorRewardInput } from './economy';
import { seeded } from './rng';
import {
  STARTING_DIAMONDS,
  applyReward,
  campaignComplete,
  canUpgrade,
  defaultSave,
  nextSector,
  parseSave,
  recordClear,
  unlockedWeapons,
  upgradeWeapon,
} from './save';
import { clampSensitivity, defaultSettings, parseSettings } from './settings';
import { FAR_LINE, starCount, starGoals } from './stars';
import { UPGRADES, applyOffer, buildSummary, newBuild } from './upgrades';

describe('save', () => {
  it('starts with four weapons unlocked and a crate’s worth of diamonds', () => {
    const s = defaultSave();
    expect(unlockedWeapons(s)).toEqual(['blaster', 'wings', 'laser', 'drones']);
    expect(s.diamonds).toBe(STARTING_DIAMONDS);
    expect(s.diamonds).toBeGreaterThanOrEqual(CRATES[0].cost);
  });

  it('migrates a v1 save, keeping the sector you reached', () => {
    const s = parseSave({ sector: 4, bestSector: 7 });
    expect(s.version).toBe(2);
    expect(s.unlockedSector).toBe(7);
    expect(s.weapons.blaster.level).toBe(1);
  });

  it('survives junk and round-trips through JSON', () => {
    expect(parseSave('nonsense')).toEqual(defaultSave());
    expect(parseSave({ version: 2, coins: -5, diamonds: 'x', weapons: { blaster: { level: 99 } } }).weapons.blaster.level).toBe(10);
    const s = defaultSave();
    s.coins = 123;
    s.stars[3] = 2;
    s.weapons.laser.cards = 9;
    expect(parseSave(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it('upgrading spends cards and coins, and unlocks new weapons along the way', () => {
    const s = defaultSave();
    expect(canUpgrade(s, 'blaster')).toBe(false);
    s.coins = 10_000;
    s.weapons.blaster.cards = 100;
    expect(upgradeWeapon(s, 'blaster')).toEqual([]);
    expect(s.weapons.blaster.level).toBe(2);
    expect(s.weapons.blaster.cards).toBe(100 - upgradeCost(1)!.cards);
    expect(s.coins).toBe(10_000 - upgradeCost(1)!.coins);
    // Blaster LV 3 unlocks the Arc Coil.
    expect(upgradeWeapon(s, 'blaster')).toEqual(['arc']);
    expect(s.weapons.arc.level).toBe(1);
  });

  it('stops at the max level', () => {
    const s = defaultSave();
    s.weapons.blaster.level = PERM_MAX_LEVEL;
    s.weapons.blaster.cards = 9999;
    s.coins = 999_999;
    expect(canUpgrade(s, 'blaster')).toBe(false);
    expect(upgradeWeapon(s, 'blaster')).toBeNull();
  });

  it('records best stars and reports only the new ones', () => {
    const s = defaultSave();
    expect(recordClear(s, 1, 2)).toBe(2);
    expect(s.unlockedSector).toBe(2);
    expect(recordClear(s, 1, 1)).toBe(0);
    expect(s.stars[1]).toBe(2);
    expect(recordClear(s, 1, 3)).toBe(1);
  });
});

describe('campaign', () => {
  it('caps progress at sector 30 and drops junk star keys', () => {
    const s = parseSave({ ...defaultSave(), unlockedSector: 55, stars: { 3: 2, 31: 3, abc: 1 } });
    expect(s.unlockedSector).toBe(30);
    expect(s.stars).toEqual({ 3: 2 });
    recordClear(s, 30, 1);
    expect(s.unlockedSector).toBe(30);
  });

  it('launches the newest sector, then the first one missing a star once beaten', () => {
    const s = defaultSave();
    recordClear(s, 1, 3);
    expect(nextSector(s)).toBe(2);
    for (let k = 2; k <= 30; k++) recordClear(s, k, 3);
    expect(campaignComplete(s)).toBe(true);
    s.stars[12] = 2;
    expect(nextSector(s)).toBe(12);
    s.stars[12] = 3;
    expect(nextSector(s)).toBe(30);
  });
});

describe('stars', () => {
  const win = { win: true, hits: 0, maxProgress: 0.4, destroyed: 1 };
  it('awards one star per goal met', () => {
    expect(starCount(win)).toBe(3);
    expect(starCount({ ...win, hits: 1 })).toBe(2);
    expect(starGoals({ ...win, maxProgress: FAR_LINE + 0.01 })).toEqual([true, true, false]);
    expect(starCount({ ...win, win: false })).toBe(0);
  });
});

describe('rewards', () => {
  const base: SectorRewardInput = {
    sector: 6,
    win: true,
    stars: 3,
    newStars: 0,
    firstClear: false,
    boss: false,
    destroyed: 1,
    unlocked: ['blaster', 'laser', 'drones'],
  };
  const avg = (input: SectorRewardInput, field: 'coins' | 'diamonds' | 'cards') => {
    const rng = seeded(5);
    let sum = 0;
    for (let i = 0; i < 2000; i++) {
      const r = sectorReward(input, rng);
      sum += field === 'cards' ? Object.values(r.cards).reduce((a, b) => a + (b ?? 0), 0) : r[field];
    }
    return sum / 2000;
  };

  it('pays more for more stars, first clears and bosses', () => {
    expect(avg(base, 'coins')).toBeGreaterThan(avg({ ...base, stars: 1 }, 'coins'));
    expect(avg({ ...base, firstClear: true }, 'diamonds')).toBeGreaterThan(avg(base, 'diamonds'));
    expect(avg({ ...base, firstClear: true, boss: true }, 'diamonds')).toBeGreaterThan(avg({ ...base, firstClear: true }, 'diamonds'));
    expect(avg(base, 'cards')).toBeGreaterThan(avg({ ...base, stars: 1 }, 'cards'));
  });

  it('scales coins with difficulty', () => {
    expect(avg({ ...base, coinMult: 1.5 }, 'coins')).toBeGreaterThan(avg(base, 'coins') * 1.4);
    expect(avg({ ...base, coinMult: 0.75 }, 'coins')).toBeLessThan(avg(base, 'coins') * 0.8);
  });

  it('gives a small consolation for a loss, and never diamonds', () => {
    const loss = { ...base, win: false, stars: 0, destroyed: 0.7 };
    expect(avg(loss, 'coins')).toBeGreaterThan(0);
    expect(avg(loss, 'coins')).toBeLessThan(avg({ ...base, stars: 1 }, 'coins'));
    expect(avg(loss, 'diamonds')).toBe(0);
  });

  it('only drops cards for unlocked weapons', () => {
    const rng = seeded(2);
    for (let i = 0; i < 500; i++) {
      for (const k of Object.keys(sectorReward(base, rng).cards)) expect(base.unlocked).toContain(k);
    }
  });

  it('crates honour their guaranteed rarity when you own such a weapon', () => {
    const rng = seeded(4);
    const vault = CRATES.find((c) => c.id === 'quasar')!;
    for (let i = 0; i < 300; i++) {
      const r = openCrate(vault, ['blaster', 'laser', 'singularity'], rng);
      expect(r.cards.singularity ?? 0).toBeGreaterThan(0);
    }
    // No epic weapon owned yet: still pays out.
    const r = openCrate(vault, ['blaster'], rng);
    expect(r.cards.blaster).toBeGreaterThan(0);
  });

  it('applyReward adds everything to the save', () => {
    const s = defaultSave();
    applyReward(s, { coins: 50, diamonds: 4, cards: { laser: 3 } });
    expect(s.coins).toBe(50);
    expect(s.diamonds).toBe(STARTING_DIAMONDS + 4);
    expect(s.weapons.laser.cards).toBe(3);
  });
});

describe('settings', () => {
  it('fills in defaults and clamps sensitivity to its steps', () => {
    expect(parseSettings(null)).toEqual(defaultSettings());
    expect(parseSettings({ dragSensitivity: 9, screenShake: false }).dragSensitivity).toBe(2.5);
    expect(parseSettings({ screenShake: false }).screenShake).toBe(false);
    expect(parseSettings({ hpNumbers: 'yes' }).hpNumbers).toBe(true);
    expect(clampSensitivity(1.1)).toBe(1);
    expect(clampSensitivity(0.1)).toBe(0.5);
  });

  it('remembers a valid difficulty and defaults to medium', () => {
    expect(defaultSettings().difficulty).toBe('medium');
    expect(parseSettings({ difficulty: 'hard' }).difficulty).toBe('hard');
    expect(parseSettings({ difficulty: 'nightmare' }).difficulty).toBe('medium');
  });
});

describe('buildSummary', () => {
  it('is empty for a fresh run and lists what was picked', () => {
    const b = newBuild();
    expect(buildSummary(b)).toEqual([]);
    applyOffer(b, { def: UPGRADES.find((d) => d.id === 'plasma')!, rarity: 'rare' });
    applyOffer(b, { def: UPGRADES.find((d) => d.id === 'laser')!, rarity: 'rare' });
    expect(buildSummary(b)).toEqual(['Ricochet Laser LV 1', 'Damage +15%']);
  });
});
