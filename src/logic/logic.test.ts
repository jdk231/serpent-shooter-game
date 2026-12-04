import { describe, expect, it } from 'vitest';
import { DIFFICULTY_ORDER } from './difficulty';
import { SECTOR_COUNT, basePressure, hpBudget, levelConfig, sectorPlan } from './levels';
import { SERPENTS } from './serpents';
import { buildShape } from './shapes';
import { Path } from './path';
import { buildSerpentine } from './serpentine';
import { Worm, segmentKinds, type WormOptions } from './worm';

describe('Path', () => {
  it('measures and samples a straight line', () => {
    const p = new Path([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]);
    expect(p.length).toBeCloseTo(100);
    expect(p.pointAt(50).x).toBeCloseTo(50);
    expect(p.pointAt(-10).x).toBeCloseTo(0);
    expect(p.pointAt(999).x).toBeCloseTo(100);
    expect(p.angleAt(50)).toBeCloseTo(0);
  });

  it('follows corners by arc length', () => {
    const p = new Path([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ]);
    expect(p.length).toBeCloseTo(200);
    const q = p.pointAt(150);
    expect(q.x).toBeCloseTo(100);
    expect(q.y).toBeCloseTo(50);
  });
});

describe('buildSerpentine', () => {
  const opts = { left: 70, right: 1010, top: 350, bottom: 1380, rows: 4, startSide: 'left' as const, endY: 1640 };

  it('starts top-left and ends at the centre of the defense line', () => {
    const pts = buildSerpentine(opts);
    expect(pts[0].y).toBeCloseTo(350);
    expect(pts[0].x).toBeLessThan(540);
    const end = pts[pts.length - 1];
    expect(end.x).toBeCloseTo(540);
    expect(end.y).toBeCloseTo(1640);
  });

  it('is continuous and stays inside the bounds', () => {
    const path = new Path(buildSerpentine({ ...opts, rows: 6, startSide: 'right' }));
    let prev = path.pointAt(0);
    for (let d = 2; d <= path.length; d += 2) {
      const p = path.pointAt(d);
      expect(Math.hypot(p.x - prev.x, p.y - prev.y)).toBeLessThan(3);
      expect(p.x).toBeGreaterThanOrEqual(69);
      expect(p.x).toBeLessThanOrEqual(1011);
      prev = { ...p };
    }
  });
});

describe('Worm', () => {
  const base: WormOptions = {
    count: 10,
    segmentHp: 3,
    headHp: 10,
    speed: 100,
    spacing: 50,
    chestEvery: 5,
    knockback: 20,
    knockbackSpeed: 1000,
    catchUpSpeed: 500,
    hpVariance: 0,
  };
  const run = (w: Worm, seconds: number) => {
    for (let f = Math.round(seconds * 60); f > 0; f--) w.update(1 / 60);
  };

  it('places cargo pods every Nth segment with extra HP', () => {
    const w = new Worm(base);
    const kinds = w.segments.map((s) => s.kind);
    expect(kinds[4]).toBe('chest');
    expect(kinds[9]).toBe('chest');
    expect(kinds.filter((k) => k === 'chest')).toHaveLength(2);
    expect(w.segments[4].hp).toBeGreaterThan(w.segments[0].hp);
  });

  it('trails segments behind the head at fixed spacing', () => {
    const w = new Worm(base);
    run(w, 3);
    expect(w.headD).toBeCloseTo(300, 0);
    w.segments.forEach((s, i) => expect(s.d).toBeCloseTo(w.headD - (i + 1) * 50, 0));
  });

  it('closes the gap after a middle segment dies and knocks the head back', () => {
    const w = new Worm(base);
    run(w, 3);
    const before = w.headD;
    const res = w.damageSegment(2, 99);
    expect(res.killed).toBe(true);
    expect(w.segments).toHaveLength(9);
    run(w, 0.5);
    expect(w.headD).toBeCloseTo(before + 50 - 20, 0);
    w.segments.forEach((s, i) => expect(s.d).toBeCloseTo(w.headD - (i + 1) * 50, 0));
  });

  it('keeps the head shielded until the body is gone', () => {
    const w = new Worm({ ...base, count: 2, chestEvery: 0 });
    expect(w.damageHead(5)).toBe(false);
    expect(w.headHp).toBe(10);
    w.damageSegment(0, 99);
    w.damageSegment(0, 99);
    expect(w.headVulnerable).toBe(true);
    expect(w.damageHead(9)).toBe(false);
    expect(w.damageHead(1)).toBe(true);
    expect(w.dead).toBe(true);
    expect(w.remainingFraction).toBe(0);
  });
});

describe('levelConfig', () => {
  it('base pressure never drops from one sector to the next', () => {
    for (let s = 1; s < SECTOR_COUNT; s++) expect(basePressure(s + 1)).toBeGreaterThan(basePressure(s));
    expect(basePressure(1)).toBeCloseTo(1.3);
  });

  it('is a 30-sector campaign with a boss every 5th sector and a final boss', () => {
    expect(SECTOR_COUNT).toBe(30);
    for (let s = 1; s <= SECTOR_COUNT; s++) {
      expect(levelConfig(s).serpent.boss).toBe(s % 5 === 0);
    }
    expect(sectorPlan(30).kind).toBe('eclipse');
    for (let s = 1; s < 30; s++) expect(sectorPlan(s).kind).not.toBe('eclipse');
    // Out-of-range sectors clamp instead of breaking.
    expect(levelConfig(99).sector).toBe(30);
    expect(levelConfig(0).sector).toBe(1);
  });

  it('never repeats a route back-to-back and uses every route', () => {
    const shapes = new Set<string>();
    for (let s = 2; s <= SECTOR_COUNT; s++) {
      expect(sectorPlan(s).shape).not.toBe(sectorPlan(s - 1).shape);
      shapes.add(sectorPlan(s).shape);
    }
    expect(shapes.size).toBe(5);
  });

  it('each boss is tougher than the last', () => {
    const bosses = [5, 10, 15, 20, 25, 30].map((s) => levelConfig(s).pressure);
    for (let i = 1; i < bosses.length; i++) expect(bosses[i]).toBeGreaterThan(bosses[i - 1]);
  });

  it('makes hard harder than medium, and medium harder than easy, on every sector', () => {
    for (let s = 1; s <= SECTOR_COUNT; s++) {
      const [easy, medium, hard] = DIFFICULTY_ORDER.map((d) => levelConfig(s, d));
      expect(easy.pressure).toBeLessThan(medium.pressure);
      expect(medium.pressure).toBeLessThan(hard.pressure);
      expect(easy.breachTime).toBeGreaterThan(hard.breachTime);
      expect(easy.sporeInterval).toBeGreaterThan(medium.sporeInterval);
      expect(medium.sporeInterval).toBeGreaterThan(hard.sporeInterval);
      expect(hpBudget(hard).segmentHp).toBeGreaterThan(hpBudget(easy).segmentHp);
    }
  });

  it('defaults to medium', () => {
    expect(levelConfig(7)).toEqual(levelConfig(7, 'medium'));
  });

  it('puts armour plates on armoured serpents only', () => {
    const iron = segmentKinds(40, 7, SERPENTS.ironback.armorEvery);
    expect(iron.filter((k) => k === 'armor').length).toBeGreaterThan(5);
    expect(segmentKinds(40, 7, SERPENTS.void.armorEvery)).not.toContain('armor');
    // Pods win when both would land on the same segment.
    expect(segmentKinds(28, 7, 4)[27]).toBe('chest');
  });
});

describe('path shapes', () => {
  const o = { left: 70, right: 1010, top: 280, bottom: 1390, rows: 5, startSide: 'left' as const, endY: 1640 };
  for (const shape of ['serpentine', 'wave', 'zigzag', 'spiral', 'loops'] as const) {
    for (const startSide of ['left', 'right'] as const) {
      it(`${shape} (${startSide}) is continuous, in bounds, and ends at the defense line`, () => {
        const path = new Path(buildShape(shape, { ...o, startSide }));
        expect(path.length).toBeGreaterThan(2500);
        let prev = path.pointAt(0);
        for (let d = 2; d <= path.length; d += 2) {
          const p = path.pointAt(d);
          expect(Math.hypot(p.x - prev.x, p.y - prev.y)).toBeLessThan(3);
          expect(p.x).toBeGreaterThanOrEqual(o.left - 1);
          expect(p.x).toBeLessThanOrEqual(o.right + 1);
          expect(p.y).toBeGreaterThanOrEqual(o.top - 150);
          prev = { ...p };
        }
        const end = path.pointAt(path.length);
        expect(end.x).toBeCloseTo(540, 0);
        expect(end.y).toBeCloseTo(1640, 0);
      });
    }
  }
});
