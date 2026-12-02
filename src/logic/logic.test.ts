import { describe, expect, it } from 'vitest';
import { levelConfig } from './levels';
import { Path } from './path';
import { buildSerpentine } from './serpentine';
import { Worm, type WormOptions } from './worm';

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
  it('gets harder each sector', () => {
    for (let s = 1; s < 20; s++) {
      const a = levelConfig(s);
      const b = levelConfig(s + 1);
      expect(b.segmentHp).toBeGreaterThanOrEqual(a.segmentHp);
      expect(b.segments).toBeGreaterThanOrEqual(a.segments);
      expect(b.speed).toBeGreaterThanOrEqual(a.speed);
    }
  });
});
