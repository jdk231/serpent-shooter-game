export type SerpentKind = 'void' | 'viper' | 'ironback' | 'sporemaw' | 'leviathan' | 'eclipse';

export interface SerpentType {
  id: SerpentKind;
  name: string;
  /** One line for the sector list and the intro banner. */
  blurb: string;
  boss: boolean;
  speedMult: number;
  /** Multiplies how often it fires spores (2 = twice as often). */
  sporeRateMult: number;
  sporeSpeedMult: number;
  /** Spores per shot, fired in a fan. */
  sporeVolley: number;
  segmentMult: number;
  /** Every Nth body segment is an armour plate (0 = none). */
  armorEvery: number;
  /** Armour plate HP as a multiple of a body segment. */
  armorFactor: number;
  /** Head HP as a multiple of a body segment. */
  headFactor: number;
  headScale: number;
  /** Extra pressure on top of the sector's curve. */
  pressureBonus: number;
  /** Body colour gradient as HSV hue range (0–1, may wrap past 1). */
  hues: readonly [number, number];
  saturation: number;
  /** Tint multiplied over the (pink) head sprite. */
  headTint: number;
}

export const SERPENTS: Record<SerpentKind, SerpentType> = {
  void: {
    id: 'void',
    name: 'Void Serpent',
    blurb: 'The common star-eater.',
    boss: false,
    speedMult: 1,
    sporeRateMult: 1,
    sporeSpeedMult: 1,
    sporeVolley: 1,
    segmentMult: 1,
    armorEvery: 0,
    armorFactor: 1,
    headFactor: 10,
    headScale: 1,
    pressureBonus: 0,
    hues: [0.87, 0.62],
    saturation: 0.62,
    headTint: 0xffffff,
  },
  viper: {
    id: 'viper',
    name: 'Solar Viper',
    blurb: 'Fast and fragile. Its spores fly faster too.',
    boss: false,
    speedMult: 1.3,
    sporeRateMult: 1,
    sporeSpeedMult: 1.15,
    sporeVolley: 1,
    segmentMult: 0.9,
    armorEvery: 0,
    armorFactor: 1,
    headFactor: 8,
    headScale: 0.95,
    pressureBonus: 0,
    hues: [0.98, 1.08],
    saturation: 0.72,
    headTint: 0xffb070,
  },
  ironback: {
    id: 'ironback',
    name: 'Ironback',
    blurb: 'Slow, with heavy armour plates along its spine.',
    boss: false,
    speedMult: 0.88,
    sporeRateMult: 0.8,
    sporeSpeedMult: 1,
    sporeVolley: 1,
    segmentMult: 1,
    armorEvery: 4,
    armorFactor: 3,
    headFactor: 12,
    headScale: 1.05,
    pressureBonus: 0,
    hues: [0.44, 0.56],
    saturation: 0.55,
    headTint: 0x9ff5e6,
  },
  sporemaw: {
    id: 'sporemaw',
    name: 'Sporemaw',
    blurb: 'Weaker hide, but it never stops spitting spores.',
    boss: false,
    speedMult: 0.95,
    sporeRateMult: 1.9,
    sporeSpeedMult: 0.95,
    sporeVolley: 1,
    segmentMult: 1,
    armorEvery: 0,
    armorFactor: 1,
    headFactor: 10,
    headScale: 1,
    pressureBonus: -0.08,
    hues: [0.22, 0.36],
    saturation: 0.66,
    headTint: 0xc8ff8a,
  },
  leviathan: {
    id: 'leviathan',
    name: 'Leviathan',
    blurb: 'BOSS: a colossal serpent with an armoured head that sprays spores in volleys.',
    boss: true,
    speedMult: 0.92,
    sporeRateMult: 0.85,
    sporeSpeedMult: 1,
    sporeVolley: 3,
    segmentMult: 1.3,
    armorEvery: 6,
    armorFactor: 2.5,
    headFactor: 25,
    headScale: 1.4,
    pressureBonus: 0.1,
    hues: [0.72, 0.98],
    saturation: 0.7,
    headTint: 0xff9aa8,
  },
  eclipse: {
    id: 'eclipse',
    name: 'Eclipse Wyrm',
    blurb: 'FINAL BOSS: the serpent that swallows suns. Plated, enormous, and it fires spores in wide fans.',
    boss: true,
    speedMult: 0.9,
    sporeRateMult: 0.8,
    sporeSpeedMult: 1.05,
    sporeVolley: 5,
    segmentMult: 1.4,
    armorEvery: 4,
    armorFactor: 3,
    headFactor: 40,
    headScale: 1.6,
    pressureBonus: 0.25,
    hues: [0.08, 0.16],
    saturation: 0.85,
    headTint: 0xffd070,
  },
};

/** Banner/pause text: the blurb without its "BOSS:" tag. */
export function blurbText(s: SerpentType): string {
  return s.blurb.replace(/^(FINAL )?BOSS: /, '');
}
