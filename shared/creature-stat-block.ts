import { isCreatureSize, type CreatureSize } from "./creature-library.ts";
import { MAX_CREATURE_STAT_BLOCK_BYTES } from "./resource-limits.ts";

type Ability = "str" | "dex" | "con" | "int" | "wis" | "cha";
type AbilityValues = { score: number; modifier: number; save: number };
type NamedRule = { name: string; text: string; usage?: string };

export type CreatureStatBlock = {
  formatVersion: 1;
  alignment: string;
  abilities: Record<Ability, AbilityValues>;
  initiative?: { modifier: number; score: number };
  proficiencyBonus?: number;
  xp?: number;
  lairXp?: number;
  passivePerception?: number;
  sizeOptions?: CreatureSize[];
  tags?: string[];
  armorClassNotes?: string;
  hitPointsNotes?: string;
  speedNotes?: string;
  skills?: { name: string; modifier: number }[];
  senses?: string[];
  languages?: string[];
  resistances?: string[];
  vulnerabilities?: string[];
  damageImmunities?: string[];
  conditionImmunities?: string[];
  gear?: string[];
  traits?: NamedRule[];
  actions?: NamedRule[];
  bonusActions?: NamedRule[];
  reactions?: NamedRule[];
  legendaryActions?: NamedRule[];
  legendaryActionsNotes?: string;
  lairNotes?: string;
  lairActions?: NamedRule[];
  regionalEffects?: NamedRule[];
  regionalEffectsNotes?: string;
};

export type CreatureReferenceSource = {
  rulesFamily: string;
  release?: string | null;
  title: string;
  publisher?: string;
  url?: string;
  locator?: string;
  license: string;
  attribution?: string;
  adaptationNotes?: string;
};

export type CreatureReference = {
  source: CreatureReferenceSource;
  statBlock?: CreatureStatBlock;
};

type Check = (value: unknown) => boolean;
type Checks<T> = { [K in keyof T]-?: Check };

function hasFields<T extends object>(
  value: unknown,
  checks: Checks<T>,
  required: readonly (keyof T)[],
): value is T {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  return required.every((key) => Object.hasOwn(value, key)) &&
    Object.entries(value).every(([key, field]) =>
      Object.hasOwn(checks, key) && checks[key as keyof T](field));
}

function text(maximum: number): Check {
  return (value) => typeof value === "string" && value.length <= maximum &&
    value.trim().length > 0 && !value.includes("\0");
}

function integer(minimum: number, maximum: number): Check {
  return (value) => typeof value === "number" && Number.isInteger(value) &&
    value >= minimum && value <= maximum;
}

function list(check: Check, maximum = 64): Check {
  return (value) => Array.isArray(value) && value.length <= maximum && value.every(check);
}

function sourceUrl(value: unknown): boolean {
  return typeof value === "string" && value.length <= 2048 && URL.canParse(value) &&
    ["https:", "http:"].includes(new URL(value).protocol);
}

const releaseText = text(64);
const sourceChecks: Checks<CreatureReferenceSource> = {
  rulesFamily: text(64),
  release: (value) => value === null || releaseText(value),
  title: text(160),
  publisher: text(160),
  url: sourceUrl,
  locator: text(256),
  license: text(96),
  attribution: text(2048),
  adaptationNotes: text(2048),
};

function isSource(value: unknown): value is CreatureReferenceSource {
  return hasFields(value, sourceChecks, ["rulesFamily", "title", "license"]) &&
    (value.url !== undefined || value.locator !== undefined);
}

const abilities = ["str", "dex", "con", "int", "wis", "cha"] as const;
const modifier = integer(-20, 40);
const abilityChecks: Checks<AbilityValues> = { score: integer(0, 30), modifier, save: modifier };
const ability: Check = (value) => hasFields(value, abilityChecks, ["score", "modifier", "save"]);
const ruleChecks: Checks<NamedRule> = { name: text(160), text: text(12_000), usage: text(256) };
const ruleList = list((value) => hasFields(value, ruleChecks, ["name", "text"]));
const detailList = list(text(1024));
const notes = text(4096);
const xp = integer(0, 1_000_000);

const statBlockChecks: Checks<CreatureStatBlock> = {
  formatVersion: (value) => value === 1,
  alignment: text(160),
  abilities: (value) => hasFields(value, {
    str: ability, dex: ability, con: ability, int: ability, wis: ability, cha: ability,
  }, abilities),
  initiative: (value) => hasFields(value, { modifier, score: integer(-20, 60) }, ["modifier", "score"]),
  proficiencyBonus: integer(0, 12),
  xp,
  lairXp: xp,
  passivePerception: integer(0, 60),
  sizeOptions: (value) => Array.isArray(value) && value.length > 0 && value.length <= 6 &&
    value.every(isCreatureSize) && new Set(value).size === value.length,
  tags: detailList,
  armorClassNotes: notes,
  hitPointsNotes: notes,
  speedNotes: notes,
  skills: list((value) => hasFields(value, { name: text(64), modifier }, ["name", "modifier"])),
  senses: detailList,
  languages: detailList,
  resistances: detailList,
  vulnerabilities: detailList,
  damageImmunities: detailList,
  conditionImmunities: detailList,
  gear: detailList,
  traits: ruleList,
  actions: ruleList,
  bonusActions: ruleList,
  reactions: ruleList,
  legendaryActions: ruleList,
  legendaryActionsNotes: notes,
  lairNotes: notes,
  lairActions: ruleList,
  regionalEffects: ruleList,
  regionalEffectsNotes: notes,
};

export function validateCreatureReference(value: unknown): CreatureReference | null {
  if (!hasFields<CreatureReference>(value, {
    source: isSource,
    statBlock: (block) => hasFields(block, statBlockChecks, ["formatVersion", "alignment", "abilities"]),
  }, ["source"])) return null;
  const { source, statBlock } = value;
  if (!statBlock) return value;
  if (!source.release || (source.rulesFamily === "5e-2024" && !statBlock.initiative)) return null;
  const bytes = new TextEncoder().encode(JSON.stringify(statBlock)).byteLength;
  return bytes <= MAX_CREATURE_STAT_BLOCK_BYTES ? value : null;
}
