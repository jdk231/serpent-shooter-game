export interface Vec2 {
  x: number;
  y: number;
}

/**
 * A polyline resampled at a fixed arc-length step so that looking up a
 * position by distance along the path is O(1). Every segment of the serpent
 * is just a distance along this path.
 */
export class Path {
  readonly length: number;
  readonly step: number;
  private readonly xs: Float32Array;
  private readonly ys: Float32Array;
  private readonly angles: Float32Array;

  constructor(points: readonly Vec2[], step = 2) {
    if (points.length < 2) throw new Error('Path needs at least two points');
    this.step = step;

    const cum = new Float64Array(points.length);
    for (let i = 1; i < points.length; i++) {
      cum[i] = cum[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    const total = cum[points.length - 1];
    if (total <= 0) throw new Error('Path has zero length');

    const n = Math.max(2, Math.ceil(total / step) + 1);
    this.xs = new Float32Array(n);
    this.ys = new Float32Array(n);
    this.angles = new Float32Array(n);

    let j = 0;
    for (let k = 0; k < n; k++) {
      const d = Math.min(k * step, total);
      while (j < points.length - 2 && cum[j + 1] < d) j++;
      const segLen = cum[j + 1] - cum[j];
      const t = segLen > 0 ? (d - cum[j]) / segLen : 0;
      this.xs[k] = points[j].x + (points[j + 1].x - points[j].x) * t;
      this.ys[k] = points[j].y + (points[j + 1].y - points[j].y) * t;
    }
    for (let k = 0; k < n; k++) {
      const a = Math.max(0, k - 1);
      const b = Math.min(n - 1, k + 1);
      this.angles[k] = Math.atan2(this.ys[b] - this.ys[a], this.xs[b] - this.xs[a]);
    }
    this.length = total;
  }

  /** Position at distance `d` along the path (clamped to the ends). */
  pointAt(d: number, out: Vec2 = { x: 0, y: 0 }): Vec2 {
    const f = Math.min(Math.max(d, 0), this.length) / this.step;
    const i = Math.min(Math.floor(f), this.xs.length - 2);
    const t = Math.min(f - i, 1);
    out.x = this.xs[i] + (this.xs[i + 1] - this.xs[i]) * t;
    out.y = this.ys[i] + (this.ys[i + 1] - this.ys[i]) * t;
    return out;
  }

  /** Direction of travel (radians) at distance `d`. */
  angleAt(d: number): number {
    const f = Math.min(Math.max(d, 0), this.length) / this.step;
    return this.angles[Math.min(Math.round(f), this.angles.length - 1)];
  }
}
