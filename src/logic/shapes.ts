import type { Vec2 } from './path';
import { arc, buildSerpentine, push } from './serpentine';

export type PathShape = 'serpentine' | 'wave' | 'zigzag' | 'spiral' | 'loops';

export const SHAPE_NAMES: Record<PathShape, string> = {
  serpentine: 'Switchback',
  wave: 'Ripple',
  zigzag: 'Zigzag',
  spiral: 'Spiral',
  loops: 'Loop-de-loop',
};

export interface ShapeOptions {
  left: number;
  right: number;
  top: number;
  bottom: number;
  rows: number;
  startSide: 'left' | 'right';
  endY: number;
}

/** Every shape fits inside left/right/top/bottom and ends at the centre of the defense line. */
export function buildShape(shape: PathShape, o: ShapeOptions): Vec2[] {
  switch (shape) {
    case 'serpentine':
      return buildSerpentine(o);
    case 'wave':
      return buildSerpentine({ ...o, wave: 0.22 });
    case 'loops':
      return buildSerpentine({ ...o, rows: Math.min(o.rows, 4), loops: true });
    case 'zigzag':
      return buildZigzag(o);
    case 'spiral':
      return buildSpiral(o);
  }
}

/**
 * Slanted sweeps from side to side: the path wraps around a small turning
 * circle at each edge, with straight diagonal legs between them.
 */
function buildZigzag(o: ShapeOptions): Vec2[] {
  // Small turning circles and fewer legs keep the legs visibly diagonal
  // (each internal tangent loses 2r of the drop between rows).
  const r = 60;
  const n = Math.max(3, Math.floor(o.rows) - 1);
  const cx = (o.left + o.right) / 2;
  const first = o.startSide === 'left' ? 0 : 1;
  const gap = (o.bottom - o.top - 2 * r) / (n - 1);
  // Left circles are wrapped anticlockwise on screen (angle decreasing), right ones clockwise.
  const circles = Array.from({ length: n }, (_, i) => {
    const left = (i + first) % 2 === 0;
    // The path starts where it leaves the first circle, so lift that one
    // so the wormhole sits near the top like every other shape.
    const y = i === 0 ? o.top - r + 20 : o.top + r + i * gap;
    return { x: left ? o.left + r : o.right - r, y, s: left ? -1 : 1 };
  });

  const pts: Vec2[] = [];
  let enterAngle = 0;
  for (let i = 0; i < n - 1; i++) {
    const a = circles[i];
    const b = circles[i + 1];
    // Internal tangent between two equal circles: P = A + r·n, Q = B − r·n, n·(B−A)/D = 2r/D.
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const D = Math.hypot(dx, dy);
    const base = Math.atan2(dy, dx);
    const phi = Math.acos((2 * r) / D);
    let exit = 0;
    for (const cand of [base + phi, base - phi]) {
      const nx = Math.cos(cand);
      const ny = Math.sin(cand);
      const px = a.x + r * nx;
      const py = a.y + r * ny;
      const qx = b.x - r * nx;
      const qy = b.y - r * ny;
      // Direction of travel at P when wrapping with sign s.
      const vx = -a.s * ny;
      const vy = a.s * nx;
      if ((qx - px) * vx + (qy - py) * vy > 0) exit = cand;
    }
    if (i === 0) push(pts, a.x + r * Math.cos(exit), a.y + r * Math.sin(exit));
    else arc(pts, a.x, a.y, r, enterAngle, enterAngle + sweep(a.s, enterAngle, exit));
    push(pts, b.x - r * Math.cos(exit), b.y - r * Math.sin(exit));
    enterAngle = exit + Math.PI;
  }

  // Wrap the last circle to its bottom, run toward the centre, then dive.
  const last = circles[n - 1];
  arc(pts, last.x, last.y, r, enterAngle, enterAngle + sweep(last.s, enterAngle, Math.PI / 2));
  const yb = last.y + r;
  const R2 = Math.max(20, Math.min(110, (o.endY - yb) / 2));
  const side = last.x < cx ? -1 : 1;
  push(pts, cx + side * R2, yb);
  arc(pts, cx + side * R2, yb + R2, R2, -Math.PI / 2, -Math.PI / 2 - side * (Math.PI / 2));
  push(pts, cx, Math.max(o.endY, yb + R2 + 1));
  return pts;
}

/** Signed sweep from angle `from` to `to` turning in direction s (+1 = increasing). */
function sweep(s: number, from: number, to: number): number {
  const full = Math.PI * 2;
  return s * ((((s * (to - from)) % full) + full) % full);
}

/**
 * Spirals outward from the middle of the field (the wormhole sits in the
 * centre), finishing at the bottom of the outer ring before diving down.
 */
function buildSpiral(o: ShapeOptions): Vec2[] {
  const cx = (o.left + o.right) / 2;
  const cy = (o.top + o.bottom) / 2;
  const rx = (o.right - o.left) / 2;
  const ry = (o.bottom - o.top) / 2;
  const turns = 2.5;
  const minR = 0.12;
  // Clockwise on screen when starting "left", anticlockwise otherwise.
  const dir = o.startSide === 'left' ? 1 : -1;
  const end = Math.PI / 2; // bottom of the ellipse
  const steps = 900;
  const pts: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const th = end - dir * Math.PI * 2 * turns * (1 - t);
    const r = minR + (1 - minR) * t;
    push(pts, cx + Math.cos(th) * rx * r, cy + Math.sin(th) * ry * r);
  }
  push(pts, cx, Math.max(o.endY, o.bottom + 1));
  return pts;
}
