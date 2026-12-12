import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  bestThree,
  classes,
  origins,
  paths,
  preset,
  readBuild,
  scorePool,
  sheet,
  stepHeroLevel,
  suggest,
} from "../shared/hero.ts";
import { validateCombatActionValues } from "../shared/combat-rolling.ts";
import { budgetPerHero, specimen, encounterProfiles } from "../shared/field-guide.ts";
import { spellGuide } from "../shared/spell-guide.ts";
import { credits, spellPages } from "../shared/credits.ts";
import { parseCommandRequest } from "../shared/command-parser.ts";
import {
  adjustResources,
  checkMath,
  parseJournalEvent,
  emptyJournal,
  emptyPlan,
  projectJournal,
  appendCheck,
  answerCheck,
} from "../shared/journal.ts";

test("the proposed Soldier example derives its stats and roll modifiers exactly", () => {
  const h = preset("Fighter"),
    s = sheet(h);
  assert.deepEqual(
    s.stats.map((a) => a.base),
    [15, 13, 14, 10, 12, 8],
  );
  assert.deepEqual(
    [s.maxHp, s.ac, s.speed, s.initiative, s.passive, s.stats[2].save],
    [13, 17, 30, 1, 13, 4],
  );
  assert.equal(s.actions[0].attackBonus, 5);
  assert.deepEqual(s.actions[0].damage, { count: 2, sides: 6, modifier: 3 });
  assert.deepEqual(checkMath(h, "Athletics", 0), {
    modifier: 5,
    explanation: "STR +3 +2 proficiency (Soldier)",
  });
  assert.equal(checkMath(h, "CON save", 1).modifier, 5);
  assert.equal(checkMath(h, "STR check", -1).modifier, 2);
  assert.equal(checkMath(undefined, "CON save", 4).modifier, 4);
  assert.equal(checkMath(preset("Rogue"), "Initiative", 0).modifier, 5);
  assert.equal(checkMath(preset("Rogue"), "Stealth", 0).modifier, 7);
  assert.equal(checkMath({ ...preset("Cleric"), choice: 1 }, "Religion", 0).modifier, 4);
  assert.equal(checkMath(h, "Other", -3).modifier, -3);
  assert.equal(checkMath(undefined, "DEX save", 0, "alder-24-rat").modifier, 5);
  assert.equal(checkMath(undefined, "Perception", -1, "alder-24-wolf").modifier, 4);
  assert.equal(checkMath(undefined, "Stealth", 0, "alder-14-wolf").modifier, 4);
  assert.equal(checkMath(undefined, "Initiative", 0, "alder-24-skeleton").modifier, 3);
});

test("every path, origin, tier and training combination has legal roll profiles and mapped spell references", () => {
  for (const career of classes)
    for (const choice of [0, 1])
      for (const level of [1, 2, 3])
        for (const origin of paths[career].origins) {
          const h = {
            ...preset(career),
            level,
            choice,
            origin,
            order: suggest(career, choice, []),
            boosts: [...origins[origin].options],
          };
          assert.deepEqual(readBuild(h, h), h);
          const s = sheet(h);
          assert.equal(
            s.stats.reduce((sum, a) => sum + a.boost, 0),
            3,
          );
          assert.equal(s.stats.filter((a) => a.trained).length, 2);
          assert.equal(s.tests.filter((t) => t.grant).length, career === "Rogue" ? 6 : 4);
          assert.ok(s.maxHp > 0 && s.speed > 0);
          const profiles = encounterProfiles({
            id: "x",
            hero_json: JSON.stringify(h),
            campaign_character_id: "h",
          });
          for (const profile of profiles) {
            assert.ok(validateCombatActionValues(profile), profile.name);
            assert.equal(profile.ownerId, "h");
            assert.deepEqual(profile.applicableTokenIds, ["x"]);
          }
          for (const spell of [...s.innate, ...s.book, ...s.prepared, ...s.cantrips]) {
            assert.ok(spellPages[spell], spell);
            assert.ok(spellGuide[spell], spell);
            assert.ok(spellGuide[spell][0] <= (level === 3 ? 2 : 1));
          }
        }
  assert.equal(sheet({ ...preset("Rogue"), level: 3 }).actions[0].manualRiderText.includes("2d6"), true);
  assert.equal(
    sheet({ ...preset("Fighter"), choice: 1, boosts: ["DEX", "CON"], order: suggest("Fighter", 1, []) })
      .actions[0].attackBonus,
    7,
  );
});

test("every starter class can return to the same sheet without rerolling or changing choices", () => {
  for (const career of classes) {
    const original = Object.freeze({
      ...preset(career, Array.from({ length: 6 }, (_, i) => [i + 1, 4, 5, 2])),
      choice: 1, name: "Wren", motive: "Finish the journey", revision: 8,
    });
    assert.equal(stepHeroLevel(original, "lower"), null);
    const second = stepHeroLevel(original, "advance");
    const third = stepHeroLevel(second, "advance");
    assert.equal(stepHeroLevel(third, "advance"), null);
    assert.deepEqual(third, { ...original, level: 3 });
    assert.ok(sheet(third).maxHp > sheet(second).maxHp);
    const lowered = stepHeroLevel(third, "lower");
    assert.deepEqual(sheet(lowered), sheet(second));
    assert.deepEqual(stepHeroLevel(lowered, "lower"), original);
    assert.deepEqual(sheet(stepHeroLevel(lowered, "advance")), sheet(third));
  }
});

test("rolled dice, levels and versions cannot be substituted by submitted draft values", () => {
  const rolls = [
    [1, 1, 1, 1],
    [6, 6, 6, 6],
    [3, 2, 4, 6],
    [4, 1, 4, 4],
    [6, 2, 1, 6],
    [6, 6, 6, 3],
  ];
  assert.equal(bestThree([1, 1, 2, 3]), 6);
  assert.deepEqual(scorePool(rolls), [3, 18, 13, 12, 14, 18]);
  const hero = preset("Cleric", rolls);
  assert.equal(sheet(hero).stats[4].score, 20);
  assert.deepEqual(readBuild({ ...hero, level: 3, rolls: [], revision: 40 }, hero), hero);
  assert.equal(readBuild(null, hero), null);
  for (const change of [
    { choice: -1 },
    { career: "toString" },
    { origin: "Criminal" },
    { name: "a\nb" },
    { order: [1, 1, 2, 3, 4, 5] },
    { languages: ["Giant", "Giant"] },
    { languages: ["Elvish"] },
    { boosts: ["WIS", "WIS"] },
    { boosts: ["WIS", "STR"] },
  ])
    assert.equal(readBuild({ ...hero, ...change }, hero), null);
});
test("spending, refunds and rests clamp counters, with distinct short-rest recovery", () => {
  const h = { ...preset("Fighter"), level: 2 };
  let j = emptyJournal();
  const spend = (index, delta = 1) => {
    j = adjustResources(j, { type: "resource", tokenId: "x", index, delta }, h);
  };
  spend(0);
  spend(1);
  spend(1);
  spend(2);
  spend(2);
  spend(2);
  spend(3);
  assert.deepEqual(j.spent.x, [1, 2, 2, 1]);
  j = adjustResources(j, { type: "rest", long: false, tokenId: "x" }, h);
  assert.deepEqual(j.spent.x, [1, 2, 1, 0]);
  spend(2, -1);
  spend(2, -1);
  assert.equal(j.spent.x[2], 0);
  j = adjustResources(j, { type: "rest", long: true, tokenId: "x" }, h);
  assert.deepEqual(j.spent.x, [0, 0, 0, 0]);
});
test("DM-only plan and private requests stay private, hidden DC stays hidden and each roll resolves once", () => {
  const c = {
    tokenId: "hero",
    test: "Athletics",
    mode: "disadvantage",
    private: true,
    dc: 10,
    reveal: false,
    reason: "Gate",
    modifier: 5,
  };
  const j = {
    ...emptyJournal(),
    plan: emptyPlan(),
    checks: [{ ...c, id: "a", total: null, dice: [], manual: false, explanation: "STR", name: "Test" }],
    spent: { hero: [1] },
  };
  const own = new Set(["hero"]),
    other = new Set(["other"]);
  assert.equal(projectJournal(j, true, other, own), j);
  assert.deepEqual(projectJournal(j, false, other, own), emptyJournal());
  const projected = projectJournal(j, false, own, own);
  assert.equal(projected.plan, undefined);
  assert.equal(projected.checks[0].dc, null);
  assert.deepEqual(projected.spent, { hero: [1] });
  assert.equal(
    answerCheck(j.checks[0], [4], () => 6),
    null,
  );
  const answered = answerCheck(j.checks[0], [17, 4], () => 6);
  assert.equal(answered.total, 9);
  assert.equal(
    answerCheck(answered, [], () => 8),
    null,
  );
  assert.equal(answerCheck({ ...j.checks[0], mode: "normal" }, [], () => 6).total, 11);
  const pack = Array(40).fill(j.checks[0]);
  assert.equal(appendCheck(pack, answered), null);
  pack[3] = answered;
  assert.equal(appendCheck(pack, j.checks[0]).length, 40);
  const event = { type: "request", ...c };
  for (const input of [
    event,
    { type: "plan", plan: j.plan },
    { type: "ruling", text: "Call", private: false },
    { type: "rest", tokenId: "x", long: true },
    { type: "resource", index: 0, tokenId: "x", delta: -1 },
    { type: "answer", id: "x", manual: [] },
    { type: "close", id: "x" },
    { type: "refresh", tokenId: "x" },
  ]) {
    assert.deepEqual(parseJournalEvent(input), input);
    assert.ok(parseCommandRequest({ command: "journal", payload: { event: input } }).ok);
  }
  for (const input of [
    null,
    {},
    { ...event, dc: 0 },
    { ...event, modifier: NaN },
    { ...event, test: "Hack" },
    { ...event, tokenId: "__proto__" },
    { type: "plan", plan: { ...j.plan, current: 1 } },
    { type: "answer", id: "a", manual: [21] },
    { type: "resource", index: 1, tokenId: "hero", delta: 15 },
  ])
    assert.equal(parseJournalEvent(input), null);
});
test("local rulebooks pin the credited releases, page index and curated monster actions", async () => {
  const hashes = {
    5.1: "2504d2a0abb0a4d491a939be4f17910a2dde0312570ab8d208080225ccf0a1f0",
    "5.2.1": "8974902d109d6e63672d7c490bde9ccf052410503d9cfa768237154fbc5e3d87",
  };
  for (const [release, hash] of Object.entries(hashes)) {
    const base = "public/rules/srd-" + release;
    assert.equal(
      createHash("sha256")
        .update(await readFile(base + ".pdf"))
        .digest("hex"),
      hash,
    );
    const { pages, credit } = JSON.parse(await readFile(base + "-search-v1.json", "utf8"));
    assert.ok(credit.replaceAll(" ", "").includes(credits[release].replaceAll(" ", "")));
    if (release === "5.2.1")
      for (const [spell, page] of Object.entries(spellPages)) assert.ok(pages[page - 1].includes(spell));
    for (const kind of ["wolf", "skeleton", "rat"]) {
      const b = specimen("alder-" + (release === "5.1" ? "14" : "24") + "-" + kind);
      assert.ok(pages[b.page - 1].toLowerCase().includes(b.name.toLowerCase()), b.name);
      assert.equal(b.release, release);
      assert.equal(b.xp, kind === "rat" ? 25 : 50);
      for (const a of b.actions) assert.ok(validateCombatActionValues(a));
      assert.ok((await readFile("public/alder/" + kind + "-v1.webp")).length > 1000);
    }
  }
  assert.equal(specimen("legacy"), null);
  assert.equal(budgetPerHero.length, 20);
  assert.deepEqual(budgetPerHero[0], [50, 75, 100]);
});
