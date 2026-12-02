import type * as Phaser from 'phaser';
import type { Build } from '../logic/upgrades';
import type { Beams } from './fx';

/** Target id used for the serpent's head. Body segments use their own ids (>= 0). */
export const HEAD_ID = -1;

/** Something weapons can hit this frame. */
export interface Target {
  id: number;
  x: number;
  y: number;
  r: number;
  /** Distance along the path — larger = closer to breaking through. */
  d: number;
}

export type BurstKind = 'hit' | 'crit' | 'boom' | 'void';

/** What special weapons are allowed to see and do. Implemented by GameScene. */
export interface Arena {
  readonly scene: Phaser.Scene;
  readonly build: Build;
  readonly ship: { readonly x: number; readonly y: number };
  /** Hittable targets this frame (the head only once its shield is down). */
  readonly targets: readonly Target[];
  readonly beams: Beams;
  damage(id: number, amount: number, x: number, y: number): void;
  targetById(id: number): Target | undefined;
  pushBack(px: number): void;
  burst(kind: BurstKind, x: number, y: number): void;
}

export function nearestTarget(
  targets: readonly Target[],
  x: number,
  y: number,
  maxDist = Infinity,
  exclude?: ReadonlySet<number>,
): Target | undefined {
  let best: Target | undefined;
  let bestD2 = maxDist * maxDist;
  for (const t of targets) {
    if (exclude?.has(t.id)) continue;
    const d2 = (t.x - x) ** 2 + (t.y - y) ** 2;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = t;
    }
  }
  return best;
}
