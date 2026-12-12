export const CREATURE_SIZES = ["tiny", "small", "medium", "large", "huge", "gargantuan"] as const;

export type CreatureSize = (typeof CREATURE_SIZES)[number];
export type CreatureFamily = string;

export type CreatureSpeeds = {
  walk: number;
  fly: number | null;
  swim: number | null;
  climb: number | null;
  burrow: number | null;
};

export const TOKEN_SIZE_CELLS: Record<CreatureSize, number> = {
  tiny: 0.5,
  small: 1,
  medium: 1,
  large: 2,
  huge: 3,
  gargantuan: 4,
};

export type CreatureTemplate = {
  id: string;
  name: string;
  artAsset: string;
  thumbnailAsset: string;
  family: CreatureFamily;
  creatureType: string;
  size: CreatureSize;
  defaultHp: number;
  hitDice: string | null;
  armorClass: number;
  challengeRating: string | null;
  defaultSpeed: number;
  speeds: CreatureSpeeds;
};

export const CHARACTER_ART_ASSETS = [
  "/assets/tokens/characters/dareleth-paladin-01.png",
  "/assets/tokens/characters/malichar-rogue-01.png",
  "/assets/tokens/characters/jelton-druid-01.png",
];

export function isCreatureSize(value: unknown): value is CreatureSize {
  return typeof value === "string" && CREATURE_SIZES.includes(value as CreatureSize);
}

export function tokenRadiusCells(size: CreatureSize): number {
  return Math.max(0.23, TOKEN_SIZE_CELLS[size] * 0.43);
}
