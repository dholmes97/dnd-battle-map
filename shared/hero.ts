import type { CombatActionValues, DamageType, SupportedDieSides } from "./combat-rolling.ts";

export const abilities = ["STR", "DEX", "CON", "INT", "WIS", "CHA"] as const;
export type Ability = (typeof abilities)[number];
export const skills: Record<string, Ability> = {
  Athletics: "STR",
  Acrobatics: "DEX",
  "Sleight of Hand": "DEX",
  Stealth: "DEX",
  Arcana: "INT",
  History: "INT",
  Investigation: "INT",
  Nature: "INT",
  Religion: "INT",
  "Animal Handling": "WIS",
  Insight: "WIS",
  Medicine: "WIS",
  Perception: "WIS",
  Survival: "WIS",
  Deception: "CHA",
  Intimidation: "CHA",
  Performance: "CHA",
  Persuasion: "CHA",
};
export const classes = ["Fighter", "Rogue", "Cleric", "Wizard"] as const;
export type Career = (typeof classes)[number];
export const origins = {
  Soldier: {
    options: ["STR", "CON", "DEX"],
    skills: ["Athletics", "Intimidation"],
    feat: "Savage Attacker",
    tool: "Dice set",
    gear: "Spear, shortbow, 20 arrows, dice, healer’s kit, quiver, traveler’s clothes, 14 GP",
  },
  Criminal: {
    options: ["DEX", "CON", "INT"],
    skills: ["Sleight of Hand", "Stealth"],
    feat: "Alert",
    tool: "Thieves’ tools",
    gear: "2 daggers, thieves’ tools, crowbar, 2 pouches, traveler’s clothes, 16 GP",
  },
  Sage: {
    options: ["INT", "CON", "WIS"],
    skills: ["Arcana", "History"],
    feat: "Magic Initiate · Wizard",
    tool: "Calligrapher’s supplies",
    gear: "Quarterstaff, calligrapher’s supplies, history book, 8 sheets of parchment, robe, 8 GP",
  },
  Acolyte: {
    options: ["WIS", "CHA", "INT"],
    skills: ["Insight", "Religion"],
    feat: "Magic Initiate · Cleric",
    tool: "Calligrapher’s supplies",
    gear: "Calligrapher’s supplies, book of prayers, holy symbol, 10 sheets of parchment, robe, 8 GP",
  },
} as const;
export type Origin = keyof typeof origins;
export const paths = {
  Fighter: {
    name: "Bram Ironbank",
    species: "Dwarf",
    die: 10,
    saves: ["STR", "CON"],
    origins: ["Soldier", "Criminal"],
    choices: ["Defense · chain mail", "Archery · studded leather"],
    page: 47,
    subclass: "Champion",
    role: "Hold the bridge",
    cue: "Stand between danger and a friend. Scout for trouble or force a stuck gate.",
    motive: "My sister is on the last ferry.",
  },
  Rogue: {
    name: "Pip Fernwick",
    species: "Halfling",
    die: 8,
    saves: ["DEX", "INT"],
    origins: ["Criminal", "Soldier"],
    choices: ["Expertise · Stealth & Perception", "Expertise · Acrobatics & Investigation"],
    page: 61,
    subclass: "Thief",
    role: "Find another way",
    cue: "Slip into cover and strike beside an ally. Search the mill for a hidden route.",
    motive: "I know these banks better than the ferryman.",
  },
  Cleric: {
    name: "Nessa Goldwake",
    species: "Dwarf",
    die: 8,
    saves: ["WIS", "CHA"],
    origins: ["Acolyte", "Soldier"],
    choices: ["Protector · shelter", "Thaumaturge · light"],
    page: 36,
    subclass: "Life Domain",
    role: "Keep friends standing",
    cue: "Bless the party or mend a wound. Ask the keeper what really happened.",
    motive: "I promised the keeper nobody would be left behind.",
  },
  Wizard: {
    name: "Tavi Quill",
    species: "Halfling",
    die: 6,
    saves: ["INT", "WIS"],
    origins: ["Sage", "Criminal"],
    choices: ["Scholar · wards", "Scholar · discovery"],
    page: 77,
    subclass: "Evoker",
    role: "Change the odds",
    cue: "Cast from safety. Use a spectral hand to inspect something out of reach.",
    motive: "The bell rings in a language I almost understand.",
  },
} as const;
export const languages = [
  "Common Sign Language",
  "Draconic",
  "Dwarvish",
  "Elvish",
  "Giant",
  "Gnomish",
  "Goblin",
  "Halfling",
  "Orc",
];
export const standard = [15, 14, 13, 12, 10, 8];
export type Hero = {
  career: Career;
  name: string;
  pronouns: string;
  motive: string;
  origin: Origin;
  choice: 0 | 1;
  level: 1 | 2 | 3;
  languages: string[];
  rolls: number[][];
  order: number[];
  boosts: Ability[];
  revision: number;
};

export type LevelChange = "advance" | "lower";

// Campaign sheets derive HP, class features, and resources from the stored build.
// A level change never creates a new build or rerolls the character's scores.
export function stepHeroLevel(hero: Hero, change: LevelChange): Hero | null {
  const level = hero.level + (change === "advance" ? 1 : -1);
  if (level !== 1 && level !== 2 && level !== 3) return null;
  return { ...hero, level };
}

export const portrait = (c: Career) => `/alder/${c.toLowerCase()}-v1.webp`;
export const signed = (v: number) => (v < 0 ? String(v) : "+" + v);
export const bestThree = (dice: number[]) => dice.reduce((a, b) => a + b, 0) - Math.min(...dice);
export const scorePool = (rolls: number[][]) => (rolls.length === 6 ? rolls.map(bestThree) : standard);
export function suggest(career: Career, choice: number, rolls: number[][]) {
  const priority =
    career === "Fighter"
      ? choice
        ? [2, 0, 1, 4, 3, 5]
        : [0, 2, 1, 4, 3, 5]
      : career === "Rogue"
        ? [5, 0, 2, 1, 3, 4]
        : career === "Cleric"
          ? [4, 2, 1, 5, 0, 3]
          : [5, 1, 2, 0, 3, 4];
  const pool = scorePool(rolls);
  const sorted = pool.map((_, i) => i).sort((a, b) => pool[b] - pool[a]);
  return priority.map((i) => sorted[i]);
}
export function preset(career: Career, rolls: number[][] = []): Hero {
  const info = paths[career],
    origin = info.origins[0];
  return {
    career,
    name: info.name,
    pronouns: "",
    motive: info.motive,
    origin,
    level: 1,
    choice: 0,
    revision: 1,
    languages: [info.species === "Dwarf" ? "Dwarvish" : "Halfling", "Elvish"],
    rolls,
    order: suggest(career, 0, rolls),
    boosts: origins[origin].options.slice(0, 2),
  };
}
// Never take dice, level, or sheet revisions from a browser.
export function readBuild(input: unknown, base: Hero): Hero | null {
  if (!input || typeof input !== "object") return null;
  const h = input as Hero;
  if (
    !classes.includes(h.career) ||
    !paths[h.career].origins.some((o) => o === h.origin) ||
    ![0, 1].includes(h.choice) ||
    !Array.isArray(h.order) ||
    h.order.length !== 6 ||
    new Set(h.order).size !== 6 ||
    !h.order.every((n) => Number.isInteger(n) && n >= 0 && n < 6) ||
    !Array.isArray(h.languages) ||
    h.languages.length !== 2 ||
    new Set(h.languages).size !== 2 ||
    !h.languages.every((l) => languages.includes(l)) ||
    !Array.isArray(h.boosts) ||
    ![2, 3].includes(h.boosts.length) ||
    new Set(h.boosts).size !== h.boosts.length ||
    !h.boosts.every((a) => origins[h.origin].options.some((b) => a === b))
  )
    return null;
  for (const [s, n] of [
    [h.name, 40],
    [h.pronouns, 28],
    [h.motive, 180],
  ] as const)
    if (typeof s !== "string" || s.length > n || /[\p{Cc}]/u.test(s)) return null;
  return {
    ...base,
    career: h.career,
    name: h.name.trim(),
    pronouns: h.pronouns.trim(),
    motive: h.motive.trim(),
    origin: h.origin,
    choice: h.choice,
    order: h.order,
    languages: h.languages,
    boosts: h.boosts,
  };
}
export function attack(
  name: string,
  attackBonus: number,
  count: number,
  sides: SupportedDieSides,
  modifier: number,
  damageType: DamageType,
  range?: number,
  rider?: string,
): CombatActionValues {
  return {
    name,
    attackBonus,
    attackKind: range ? "ranged" : "melee",
    damage: { count, sides, modifier },
    damageType,
    rangeFeet: range ?? null,
    reachFeet: range ? null : 5,
    alternateDamage: null,
    manualRider: !!rider,
    manualRiderText: rider ?? null,
  };
}
export type Resource = { name: string; max: number; short?: number };
export function sheet(h: Hero) {
  const c = h.career,
    info = paths[c],
    o = origins[h.origin],
    l = h.level,
    alt = h.choice === 1;
  const dwarf = info.species === "Dwarf",
    pool = scorePool(h.rolls);
  const stats = abilities.map((key, i) => {
    const base = pool[h.order[i]],
      boost = h.boosts.includes(key) ? (h.boosts.length === 2 && h.boosts[0] === key ? 2 : 1) : 0;
    const score = base + boost,
      mod = Math.floor((score - 10) / 2),
      trained = info.saves.some((a) => a === key);
    return { key, base, boost, score, mod, save: mod + (trained ? 2 : 0), trained };
  });
  const [str, dex, con, int, wis] = stats.map((a) => a.mod);
  const trained =
    c === "Fighter"
      ? ["Perception", "Survival"]
      : c === "Rogue"
        ? ["Acrobatics", "Investigation", "Perception", h.origin === "Criminal" ? "Deception" : "Stealth"]
        : c === "Cleric"
          ? ["Medicine", "Persuasion"]
          : ["Investigation", "Nature"];
  const expert =
    c === "Rogue"
      ? alt
        ? ["Acrobatics", "Investigation"]
        : ["Stealth", "Perception"]
      : c === "Wizard" && l >= 2
        ? ["Investigation"]
        : [];
  const tests = Object.entries(skills).map(([name, key]) => {
    const mod = stats[abilities.indexOf(key)].mod;
    const grant = o.skills.some((s) => s === name) ? h.origin : trained.includes(name) ? c : "";
    const bonus = expert.includes(name) ? 4 : grant ? 2 : 0;
    const extra = c === "Cleric" && alt && ["Arcana", "Religion"].includes(name) ? Math.max(1, wis) : 0;
    return { name, key, grant, mod, bonus, extra, total: mod + bonus + extra };
  });
  const maxHp = info.die + con + (l - 1) * Math.max(1, info.die / 2 + 1 + con) + (dwarf ? l : 0);
  const ac =
    c === "Fighter"
      ? alt
        ? 12 + dex
        : 17
      : c === "Rogue"
        ? 11 + dex
        : c === "Cleric"
          ? 15 + Math.min(2, dex)
          : 10 + dex;
  const armor =
    c === "Fighter"
      ? alt
        ? "Studded leather · 12 + DEX"
        : "Chain mail · 16 + 1 Defense · Stealth disadvantage"
      : c === "Rogue"
        ? "Leather · 11 + DEX"
        : c === "Cleric"
          ? "Chain shirt · 13 + DEX (max 2) + shield 2"
          : "Unarmored · 10 + DEX";
  const speed = c === "Fighter" && !alt && stats[0].score < 13 ? 20 : 30;
  const actions: CombatActionValues[] = [],
    features: string[] = [],
    resources: Resource[] = [{ name: "Hit dice d" + info.die, max: l }];
  const prepared: string[] = [],
    cantrips: string[] = [],
    book: string[] = [],
    innate: string[] = [];
  let kit = "";
  if (dwarf) {
    features.push(
      "Darkvision 120 ft · Poison resistance and advantage against Poisoned · Dwarven Toughness adds 1 HP per level.",
      "Stonecunning · Bonus action on stone for 60 ft Tremorsense for 10 minutes.",
    );
    resources.push({ name: "Stonecunning", max: 2 });
  } else
    features.push(
      "Brave · Advantage against Frightened. Move through larger creatures. Hide behind a creature at least one size larger.",
      "Luck · When a d20 test shows 1 you may reroll that die and must use the new result. Resolve this exception with the DM.",
    );
  if (h.origin === "Criminal")
    features.push(
      "Alert · Add proficiency to initiative. After rolling, you can swap with a willing ally if both can act.",
    );
  if (h.origin === "Soldier")
    features.push(
      "Savage Attacker · Once per turn on a weapon hit you can roll the weapon dice twice and choose the result. Resolve with the DM.",
    );
  if (c === "Fighter") {
    kit = alt
      ? "Studded leather, scimitar, shortsword, longbow, 20 arrows, quiver, dungeoneer’s pack, 11 GP"
      : "Chain mail, greatsword, flail, 8 javelins, dungeoneer’s pack, 4 GP";
    if (alt)
      actions.push(
        attack(
          "Longbow",
          dex + 4,
          1,
          8,
          dex,
          "piercing",
          150,
          "Slow · Long range 600 ft. Heavy requires DEX 13 to avoid disadvantage.",
        ),
        attack("Scimitar", dex + 2, 1, 6, dex, "slashing", undefined, "Nick"),
        attack("Shortsword", dex + 2, 1, 6, dex, "piercing", undefined, "Vex"),
      );
    else
      actions.push(
        attack(
          "Greatsword",
          str + 2,
          2,
          6,
          str,
          "slashing",
          undefined,
          "Graze on a miss is manual. Heavy requires STR 13 to avoid disadvantage.",
        ),
        attack("Javelin", str + 2, 1, 6, str, "piercing", 30, "Slow · Long range 120 ft"),
        attack("Flail", str + 2, 1, 8, str, "bludgeoning", undefined, "Sap"),
      );
    features.push(
      alt
        ? "Archery · +2 included on ranged weapon attacks. Masteries are Longbow, Scimitar and Shortsword."
        : "Defense · +1 included in AC. Masteries are Greatsword, Javelin and Flail.",
      "Second Wind · Bonus action to heal 1d10 + level.",
    );
    resources.push({ name: "Second Wind", max: 2, short: 1 });
    if (l >= 2) {
      features.push(
        "Action Surge · One extra action except Magic. Tactical Mind · Spend Second Wind to add 1d10 to a failed ability check. Keep the use on a failure.",
      );
      resources.push({ name: "Action Surge", max: 1, short: 1 });
    }
    if (l === 3)
      features.push(
        "Champion · Weapon and unarmed criticals on 19–20. Advantage on initiative and Athletics. After a critical you can move half speed without opportunity attacks.",
      );
  }
  if (c === "Rogue") {
    kit = "Leather, 2 daggers, shortsword, shortbow, 20 arrows, quiver, thieves’ tools, burglar’s pack, 8 GP";
    const sneak = `Sneak Attack · Check advantage or adjacent ally and no disadvantage. Once per turn add ${l === 3 ? 2 : 1}d6 manually.`;
    actions.push(
      attack("Shortbow", dex + 2, 1, 6, dex, "piercing", 80, sneak + " Vex · Long range 320 ft"),
      attack("Shortsword", dex + 2, 1, 6, dex, "piercing", undefined, sneak),
      attack("Dagger", dex + 2, 1, 4, dex, "piercing", undefined, sneak + " Nick"),
    );
    features.push(
      sneak,
      "An ally beside a lock can Help if proficient, or try another route. Use thieves’ tools for a lock. Add proficiency only once, even if a skill also applies.",
      "Mastery · Shortbow (Vex) and dagger (Nick). Thieves’ tools and Thieves’ Cant.",
    );
    if (l >= 2) features.push("Cunning Action · Dash, Disengage or Hide as a bonus action.");
    if (l === 3)
      features.push(
        "Thief · Climb at walking speed, jump with DEX and use Fast Hands for a suitable check, object or item. Steady Aim trades this turn’s movement and bonus action for advantage on your next attack this turn.",
      );
  }
  if (c === "Cleric") {
    kit = "Chain shirt, shield, mace, holy symbol, priest’s pack, 7 GP";
    actions.push(
      attack("Mace", str + 2, 1, 6, str, "bludgeoning"),
      attack(
        "Guiding Bolt",
        wis + 2,
        4,
        6,
        0,
        "radiant",
        120,
        "Spend a slot. Next attack against this target before the end of your next turn has advantage.",
      ),
    );
    cantrips.push("Guidance", "Sacred Flame", "Thaumaturgy");
    if (alt) cantrips.push("Mending");
    prepared.push("Bless", "Cure Wounds", "Guiding Bolt", alt ? "Healing Word" : "Shield of Faith");
    if (l >= 2) {
      prepared.push("Command");
      features.push("Channel Divinity · Choose Divine Spark or Turn Undead.");
      resources.push({ name: "Channel Divinity", max: 2, short: 1 });
    }
    if (l === 3) {
      prepared.push("Hold Person", "Silence", "Spiritual Weapon", "Aid", "Lesser Restoration");
      features.push(
        "Life Domain · Aid, Bless, Cure Wounds and Lesser Restoration always prepared. Disciple of Life adds 2 + slot level to immediate healing with a slot. Preserve Life uses Channel Divinity.",
      );
    }
    features.push(
      alt
        ? "Thaumaturge · Extra cantrip and WIS bonus (minimum 1) on Arcana and Religion."
        : "Protector · Heavy armor training and martial proficiency.",
    );
  }
  if (c === "Wizard") {
    kit = "2 daggers, arcane focus staff, robe, spellbook, scholar’s pack, 5 GP";
    actions.push(
      attack("Fire Bolt", int + 2, 1, 10, 0, "fire", 120),
      attack("Dagger", dex + 2, 1, 4, dex, "piercing"),
    );
    cantrips.push("Fire Bolt", "Mage Hand", "Minor Illusion");
    prepared.push("Shield", "Mage Armor", "Magic Missile", alt ? "Detect Magic" : "Thunderwave");
    book.push("Shield", "Mage Armor", "Magic Missile", "Thunderwave", "Detect Magic", "Sleep");
    if (l >= 2) {
      book.push("Fog Cloud", "Grease");
      prepared.push("Sleep");
      features.push("Scholar · Expertise in Investigation.");
    }
    if (l === 3) {
      book.push("Misty Step", "Invisibility", "Scorching Ray", "Shatter");
      prepared.push("Misty Step");
      features.push(
        "Evoker · Evocation Savant adds Scorching Ray and Shatter. Potent Cantrip deals half damage on a miss or successful save, without extra effects. Resolve manually.",
      );
    }
    features.push(
      "Ritual Adept · Cast rituals from your book. Arcane Recovery after a short rest restores slots totaling half your level rounded up, once per long rest.",
    );
    resources.push({ name: "Arcane Recovery", max: 1 });
  }
  if (c === "Cleric" || c === "Wizard") {
    resources.push({ name: "Level 1 slots", max: [0, 2, 3, 4][l] });
    if (l === 3) resources.push({ name: "Level 2 slots", max: 2 });
  }
  if (h.origin === "Acolyte" || h.origin === "Sage") {
    innate.push(
      ...(h.origin === "Acolyte"
        ? ["Light", "Spare the Dying", "Sanctuary"]
        : ["Light", "Prestidigitation", "Feather Fall"]),
    );
    resources.push({ name: "Magic Initiate", max: 1 });
    features.push(
      "Magic Initiate · Last listed origin spell is always prepared. Cast it once free per long rest or spend a slot.",
    );
  }
  const casting = c === "Cleric" ? wis : c === "Wizard" ? int : null;
  const held =
    c === "Cleric"
      ? "Carry the shield with your holy symbol and leave the other hand free for gestures. Draw your mace to fight."
      : c === "Wizard"
        ? "Carry your focus staff with a free hand for spells."
        : c === "Rogue"
          ? "Shortbow ready in both hands. Stow it to draw a blade."
          : alt
            ? "Longbow ready in both hands."
            : "Greatsword ready in both hands.";
  const training =
    c === "Fighter"
      ? "All armor and shields."
      : c === "Cleric"
        ? alt
          ? "Light and medium armor, shields."
          : "All armor and shields."
        : c === "Rogue"
          ? "Light armor."
          : "No armor training.";
  const math =
    c === "Fighter"
      ? alt
        ? "Longbow uses DEX + 2 proficiency + 2 Archery. Its damage adds DEX."
        : "Weapon attacks use STR + 2 proficiency. Damage adds STR."
      : c === "Rogue"
        ? "These weapons use DEX + 2 proficiency to attack. Damage adds DEX."
        : c === "Cleric"
          ? "Mace uses STR + 2 to hit and STR for damage. Guiding Bolt uses WIS + 2 to hit."
          : "Fire Bolt uses INT + 2 to hit. Dagger uses DEX + 2 to hit and DEX for damage.";
  return {
    held,
    training,
    math,
    stats,
    tests,
    maxHp,
    speed,
    ac,
    armor,
    kit,
    actions,
    features,
    resources,
    prepared,
    cantrips,
    book,
    innate,
    casting,
    size: dwarf ? ("medium" as const) : ("small" as const),
    passive: 10 + tests.find((t) => t.name === "Perception")!.total,
    initiative: dex + (h.origin === "Criminal" ? 2 : 0),
    languages: [
      "Common",
      ...h.languages,
      ...(c === "Rogue" ? ["Thieves’ Cant", languages.find((lang) => !h.languages.includes(lang))!] : []),
    ],
  };
}
