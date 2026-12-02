/** Gameplay tuning. All distances are in game units (the game is 1080 wide). */
export const TUNING = {
  segRadius: 36,
  headRadius: 50,
  spacing: 62,
  knockback: 18,
  knockbackSpeed: 240,
  catchUpSpeed: 520,

  bulletSpeed: 1900,
  bulletRadius: 8,
  bulletDamage: 1,
  fireInterval: 0.11,
  gunOffset: 20,

  /** 1 = ship moves exactly as far as your finger. */
  dragSensitivity: 1.0,
  keyboardSpeed: 950,
  shipMarginX: 60,

  overchargeDuration: 6,
  overchargeFireMult: 0.55,
} as const;

export const COLORS = {
  bg: 0x05060f,
  danger: 0xff3355,
  cyan: 0x4fd8ff,
  gold: 0xffc93c,
  magenta: 0xff4fd8,
} as const;

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
