import type { CombatActionProfile } from "./combat-rolling.ts";
import { attack, sheet, type Hero } from "./hero.ts";

export type Release = "5.1" | "5.2.1";
export function specimen(id?: string | null) {
  if (!id || !/^alder-(14|24)-(wolf|rat|skeleton)$/.test(id)) return null;
  const modern = id.startsWith("alder-24"),
    key = id.split("-")[2],
    rat = key === "rat",
    wolf = key === "wolf";
  const release: Release = modern ? "5.2.1" : "5.1";
  const page = rat ? (modern ? 353 : 378) : wolf ? (modern ? 364 : 393) : modern ? 325 : 346;
  const name = rat ? "Giant Rat" : wolf ? "Wolf" : "Skeleton";
  const pack = "Pack Tactics · Advantage if an ally within 5 ft of the target isn’t incapacitated.";
  const special = rat
    ? pack + (modern ? "" : " Advantage on smell-based Perception.")
    : wolf
      ? pack +
        (modern
          ? " Knock Medium or smaller targets prone on a hit."
          : " Keen hearing and smell. On a hit, DC 11 STR save or fall prone.")
      : "Vulnerable to bludgeoning. Immune to poison, Poisoned and Exhaustion. Understands language but cannot speak.";
  const bonus = modern && !wolf ? 3 : 2;
  return {
    id,
    name,
    key,
    page,
    release,
    special,
    xp: rat ? 25 : 50,
    ac: rat ? (modern ? 13 : 12) : wolf ? (modern ? 12 : 13) : modern ? 14 : 13,
    hp: rat ? 7 : wolf ? 11 : 13,
    speed: wolf ? 40 : 30,
    init: bonus,
    stats: rat
      ? [7, modern ? 16 : 15, 11, 2, 10, 4]
      : wolf
        ? modern
          ? [14, 15, 12, 3, 12, 6]
          : [12, 15, 12, 3, 12, 6]
        : [10, modern ? 16 : 14, 15, 6, 8, 5],
    senses: rat
      ? modern
        ? "DEX save +5 · Darkvision 60 · Perception +2 · Passive 12 · Climb 30"
        : "Darkvision 60 · Passive 10"
      : wolf
        ? modern
          ? "Darkvision 60 · Perception +5 · Stealth +4 · Passive 15"
          : "Perception +3 · Stealth +4 · Passive 13"
        : "Darkvision 60 · Passive 9",
    tactic: rat
      ? "Guard the nest. Flee through the drain if given a path."
      : wolf
        ? "Circle in pairs. Retreat from fire."
        : "Hold a doorway until its orders change.",
    actions:
      rat || wolf
        ? [
            attack(
              "Bite",
              bonus + 2,
              wolf && !modern ? 2 : 1,
              wolf && modern ? 6 : 4,
              bonus,
              "piercing",
              undefined,
              special,
            ),
          ]
        : [
            attack("Shortsword", bonus + 2, 1, 6, bonus, "piercing"),
            attack("Shortbow", bonus + 2, 1, 6, bonus, "piercing", 80, "Long range 320 ft"),
          ],
  };
}

export function encounterProfiles(token: {
  id: string;
  campaign_character_id: string | null;
  hero_json?: string | null;
  catalog_creature_id?: string | null;
}): CombatActionProfile[] {
  const hero: Hero | null = token.hero_json ? JSON.parse(token.hero_json) : null;
  const block = specimen(token.catalog_creature_id);
  return (hero ? sheet(hero).actions : (block?.actions ?? [])).map((values, index) => ({
    ...values,
    id: `sheet-${token.id}-${hero?.revision ?? 0}-${index}`,
    ownerId: token.campaign_character_id ?? block?.id ?? token.id,
    ownerType: hero ? "character" : "creature",
    source: hero ? "character" : "creature-catalog",
    enabled: true,
    applicableTokenIds: [token.id],
    sortOrder: index,
  }));
}
export const budgetPerHero = [
  [50, 75, 100],
  [100, 150, 200],
  [150, 225, 400],
  [250, 375, 500],
  [500, 750, 1100],
  [600, 1000, 1400],
  [750, 1300, 1700],
  [1000, 1700, 2100],
  [1300, 2000, 2600],
  [1600, 2300, 3100],
  [1900, 2900, 4100],
  [2200, 3700, 4700],
  [2600, 4200, 5400],
  [2900, 4900, 6200],
  [3300, 5400, 7800],
  [3800, 6100, 9800],
  [4500, 7200, 11700],
  [5000, 8700, 14200],
  [5500, 10700, 17200],
  [6400, 13200, 22000],
];
