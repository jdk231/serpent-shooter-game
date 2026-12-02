/**
 * Feel/feedback tuning. All distances are in game units (the game is 1080
 * wide). Difficulty and upgrade numbers live in src/logic/balance.ts.
 */
export const TUNING = {
  segRadius: 36,
  headRadius: 50,
  spacing: 62,
  /** Push-back per destroyed segment, px along the path. */
  knockback: 10,
  knockbackSpeed: 240,
  catchUpSpeed: 520,

  bulletSpeed: 1900,
  gunOffset: 20,

  /** 1 = ship moves exactly as far as your finger. */
  dragSensitivity: 1.0,
  keyboardSpeed: 950,
  shipMarginX: 60,
  /** Spore hit radius around the ship's centre (forgiving on purpose). */
  shipHitRadius: 40,
  /** Seconds of invulnerability after taking a hit. */
  invulnTime: 1.6,

  /** Cargo capsule fall speed (px/s) and pickup radius. */
  capsuleSpeed: 300,
  capsulePickupRadius: 105,
} as const;

export const COLORS = {
  bg: 0x05060f,
  danger: 0xff3355,
  cyan: 0x4fd8ff,
  gold: 0xffc93c,
  magenta: 0xff4fd8,
} as const;

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
