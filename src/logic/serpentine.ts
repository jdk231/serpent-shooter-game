import type { Vec2 } from './path';

export interface SerpentineOptions {
  /** Leftmost x the path may reach (outer edge of the U-turns). */
  left: number;
  /** Rightmost x the path may reach. */
  right: number;
  /** y of the first row (where the wormhole sits). */
  top: number;
  /** y of the last row. */
  bottom: number;
  rows: number;
  startSide: 'left' | 'right';
  /** y where the path ends — the defense line. */
  endY: number;
  /** Rows ripple up and down by this fraction of the row gap (0 = straight). */
  wave?: number;
  /** Add a loop-the-loop in the middle of every row. */
  loops?: boolean;
}

/**
 * Back-and-forth rows joined by U-turns. The last row stops at the centre and
 * the path dives straight down at the player's defense line.
 */
export function buildSerpentine(o: SerpentineOptions): Vec2[] {
  const width = o.right - o.left;
  const span = o.bottom - o.top;
  // Rows must be close enough together that the last row can reach the centre.
  const minRows = Math.ceil(span / (width * 0.45)) + 1;
  const rows = Math.max(2, Math.floor(o.rows), minRows);
  const gap = span / (rows - 1);
  const r = gap / 2;
  const xMin = o.left + r;
  const xMax = o.right - r;
  const cx = (o.left + o.right) / 2;
  const waveAmp = (o.wave ?? 0) * gap;
  const loopR = Math.min(gap * 0.3, 110);

  const pts: Vec2[] = [];
  let dir = o.startSide === 'left' ? 1 : -1;

  for (let row = 0; row < rows; row++) {
    const y = o.top + row * gap;
    const last = row === rows - 1;
    const x0 = dir > 0 ? xMin : xMax;
    const x1 = last ? cx - dir * r : dir > 0 ? xMax : xMin;
    push(pts, x0, y);
    if (o.loops && !last) {
      // A loop hanging below the middle of the row. (The last row has none:
      // it would run into the loop above or the defense line.)
      const xm = (x0 + x1) / 2;
      rowSegment(pts, x0, xm, y, waveAmp);
      arc(pts, xm, y + loopR, loopR, -Math.PI / 2, -Math.PI / 2 + dir * Math.PI * 2);
      rowSegment(pts, xm, x1, y, waveAmp);
    } else {
      rowSegment(pts, x0, x1, y, waveAmp);
    }

    if (!last) {
      // U-turn on the side we're heading toward.
      arc(pts, x1, y + r, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * dir);
      dir = -dir;
    } else {
      // Quarter turn to face downward, ending at the centre.
      arc(pts, x1, y + r, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI / 2) * dir);
      push(pts, cx, Math.max(o.endY, y + r + 1));
    }
  }
  return pts;
}

/** A row from x0 to x1, optionally rippling (flat at both ends so the turns join smoothly). */
function rowSegment(pts: Vec2[], x0: number, x1: number, y: number, amp: number): void {
  if (amp === 0) {
    push(pts, x1, y);
    return;
  }
  const waves = Math.max(1, Math.round(Math.abs(x1 - x0) / 420));
  const steps = Math.ceil(Math.abs(x1 - x0) / 6);
  for (let i = 1; i <= steps; i++) {
    const s = i / steps;
    push(pts, x0 + (x1 - x0) * s, y + amp * Math.sin(Math.PI * 2 * waves * s) * Math.sin(Math.PI * s));
  }
}

export function push(pts: Vec2[], x: number, y: number): void {
  const last = pts[pts.length - 1];
  if (last && Math.abs(last.x - x) < 1e-6 && Math.abs(last.y - y) < 1e-6) return;
  pts.push({ x, y });
}

export function arc(pts: Vec2[], cx: number, cy: number, r: number, from: number, to: number): void {
  const steps = Math.max(8, Math.ceil((Math.abs(to - from) * r) / 4));
  for (let i = 1; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    push(pts, cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
}
