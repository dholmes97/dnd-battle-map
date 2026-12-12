import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { Miniflare } from "miniflare";
import sharp from "sharp";
import { validateCreatureReference } from "../shared/creature-stat-block.ts";

const source = {
  rulesFamily: "5e-2024",
  release: "5.2.1",
  title: "Representative SRD fixture",
  publisher: "Test publisher",
  url: "https://example.com/srd#page=254",
  locator: "p. 254",
  license: "CC-BY-4.0",
  attribution: "Test publisher, Representative SRD fixture",
  adaptationNotes: "Test-only block",
};

const statBlock = {
  formatVersion: 1,
  alignment: "Unaligned",
  abilities: {
    str: { score: 16, modifier: 3, save: 3 },
    dex: { score: 12, modifier: 1, save: 3 },
    con: { score: 14, modifier: 2, save: 2 },
    int: { score: 6, modifier: -2, save: -2 },
    wis: { score: 10, modifier: 0, save: 0 },
    cha: { score: 7, modifier: -2, save: -2 },
  },
  initiative: { modifier: 5, score: 15 },
  proficiencyBonus: 2,
  xp: 450,
  lairXp: 550,
  passivePerception: 12,
  sizeOptions: ["small", "medium"],
  tags: ["clockwork"],
  armorClassNotes: "Includes a shield.",
  hitPointsNotes: "In its lair, it starts with temporary hit points.",
  speedNotes: "Can hover.",
  skills: [{ name: "Perception", modifier: 2 }],
  senses: ["Darkvision 60 ft."],
  languages: ["Understands Common but can't speak"],
  resistances: ["Cold"],
  vulnerabilities: ["Lightning"],
  damageImmunities: ["Poison"],
  conditionImmunities: ["Poisoned"],
  gear: ["Shield", "Javelins (3)"],
  traits: [{ name: "Tireless", text: "It can remain at its post without resting." }],
  actions: [{ name: "Warning blast", usage: "Recharge 5–6", text: "Resolve a Wisdom save.\nFailure: the target retreats." }],
  bonusActions: [{ name: "Step Back", text: "The sentinel moves up to 10 feet." }],
  reactions: [{ name: "Parry", text: "It raises its shield when attacked." }],
  legendaryActions: [{ name: "Rally", text: "It signals a nearby ally." }],
  legendaryActionsNotes: "One use per round, or two in its lair.",
  lairNotes: "Its lair is a clock tower.",
  lairActions: [{ name: "Clock Strike", text: "The clock strikes on initiative count 20." }],
  regionalEffects: [{ name: "Punctuality", text: "Clocks nearby keep perfect time." }],
  regionalEffectsNotes: "All effects fade when the sentinel is defeated.",
};

test("creature references validate version, source, and bounded full stat blocks", () => {
  const sourceOnly = { source: {
    rulesFamily: source.rulesFamily, title: source.title, locator: source.locator,
    license: source.license, release: null,
  } };
  assert.deepEqual(validateCreatureReference(sourceOnly), sourceOnly);
  assert.deepEqual(validateCreatureReference({ source, statBlock }), { source, statBlock });
  assert.equal(validateCreatureReference({ source: { ...source, release: null }, statBlock }), null);
  assert.equal(validateCreatureReference({ source: { ...source, url: "javascript:alert(1)" } }), null);
  assert.equal(validateCreatureReference({ source, statBlock: { ...statBlock, initiative: null } }), null);
  assert.equal(validateCreatureReference({ source, statBlock: { ...statBlock, abilities: { dex: statBlock.abilities.dex } } }), null);
  assert.equal(validateCreatureReference({ source, statBlock: { ...statBlock, gear: [{ name: "Shield" }] } }), null);
  assert.equal(validateCreatureReference({ source, statBlock: { ...statBlock, formatVersion: 2 } }), null);
  assert.equal(validateCreatureReference({ source, statBlock: { ...statBlock, sizeOptions: ["medium", "medium"] } }), null);
  const lengthyRules = Array.from({ length: 3 }, () => ({ name: "Legend", text: "時".repeat(6000) }));
  assert.equal(validateCreatureReference({ source, statBlock: { ...statBlock, actions: lengthyRules } }), null);
});

test("the additive migration preserves existing rows and catalog imports round-trip references", async (t) => {
  const server = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    compatibilityDate: "2026-05-22",
    d1Databases: ["DB"],
    r2Buckets: ["MAP_ASSETS"],
  });
  t.after(() => server.dispose());
  const db = await server.getD1Database("DB");
  const directory = new URL("../drizzle/", import.meta.url);
  const migrations = (await readdir(directory)).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
  const referenceMigration = "0051_creature_stat_blocks.sql";
  for (const name of migrations.filter((name) => name < referenceMigration)) {
    await applyMigration(db, directory, name);
  }
  const oldTables = ["creature_catalog", "tokens", "combat_action_profiles"];
  const snapshot = () => Promise.all(oldTables.map(async (table) =>
    (await db.prepare(`SELECT * FROM ${table} ORDER BY id`).all()).results));
  const before = await snapshot();
  await applyMigration(db, directory, referenceMigration);
  assert.deepEqual(await snapshot(), before);
  assert.equal(await db.prepare("SELECT count(*) AS total FROM creature_stat_blocks").first("total"), 0);

  // Keep the preservation assertions above pinned to 0051, then run the current Worker on its schema.
  for (const name of migrations.filter((name) => name > referenceMigration)) {
    await applyMigration(db, directory, name);
  }
  const { default: worker } = await import(new URL("../dist/server/index.js", import.meta.url).href);
  const catalogToken = "test-catalog-reference-token-000001";
  const mapAssets = await server.getR2Bucket("MAP_ASSETS");
  const env = { DB: db, MAP_ASSETS: mapAssets, CATALOG_IMPORT_TOKEN: catalogToken };
  const context = { waitUntil() {}, passThroughOnException() {} };
  const importCreatures = async (creatures) => {
    // Each fixture call represents an independent import after the prior window expires.
    await db.prepare("UPDATE request_rate_limits SET window_ends_at = 0").run();
    return worker.fetch(new Request("http://localhost/api/catalog/import", {
      method: "POST",
      headers: { authorization: `Bearer ${catalogToken}`, "content-type": "application/json" },
      body: JSON.stringify({ creatures }),
    }), env, context);
  };
  const referenceRow = (id) => db.prepare(
    "SELECT * FROM creature_stat_blocks WHERE creature_catalog_id = ?",
  ).bind(id).first();

  const png = (await sharp({ create: { width: 2, height: 2, channels: 4, background: "#123456" } })
    .png().toBuffer()).toString("base64");
  const base = {
    id: "clockwork-sentinel",
    name: "Clockwork Sentinel",
    family: "construct",
    creatureType: "construct",
    size: "medium",
    defaultHp: 30,
    hitDice: "4d8 + 12",
    armorClass: 15,
    challengeRating: "2",
    speeds: { walk: 25, fly: 15 },
    source: { kind: "legacy-import-fixture" },
    imageBase64: png,
    thumbnailBase64: png,
  };
  const legacyResponse = await importCreatures([base]);
  assert.equal(legacyResponse.status, 200, await legacyResponse.clone().text());
  assert.equal(await referenceRow(base.id), null);

  const sourced = { ...base, id: "clockwork-sentinel-srd-5-2-1", reference: { source, statBlock } };
  const profile = {
    name: "Javelin", attackBonus: 5, attackKind: "ranged",
    damage: { count: 1, sides: 6, modifier: 3 }, damageType: "piercing",
    rangeFeet: 30, manualRider: false, sourceRef: "fixture-srd-5.2.1",
  };
  const richResponse = await importCreatures([{ ...sourced, actions: [profile] }]);
  assert.equal(richResponse.status, 200, await richResponse.clone().text());
  const stored = await referenceRow(sourced.id);
  assert.deepEqual(JSON.parse(stored.stat_block_json), statBlock);
  assert.deepEqual(
    [stored.rules_family, stored.source_release, stored.source_title, stored.source_publisher,
      stored.source_url, stored.source_locator, stored.license, stored.attribution, stored.adaptation_notes],
    [source.rulesFamily, source.release, source.title, source.publisher,
      source.url, source.locator, source.license, source.attribution, source.adaptationNotes],
  );
  assert.equal(await db.prepare("SELECT name FROM combat_action_profiles WHERE creature_catalog_id = ?")
    .bind(sourced.id).first("name"), profile.name);
  assert.equal(await db.prepare("SELECT count(*) AS total FROM creature_catalog WHERE name = ?")
    .bind(base.name).first("total"), 2);

  const provenanceOnly = await importCreatures([{ ...base, reference: { source: { ...source, release: null } } }]);
  assert.equal(provenanceOnly.status, 200);
  assert.equal((await referenceRow(base.id)).source_release, null);
  assert.equal((await referenceRow(base.id)).stat_block_json, null);
  const provenanceUpdate = await importCreatures([{
    ...sourced, reference: { source: { ...source, locator: "Chapter 8, p. 254" } },
  }]);
  assert.equal(provenanceUpdate.status, 200);
  assert.equal((await referenceRow(sourced.id)).stat_block_json, stored.stat_block_json);
  assert.equal((await referenceRow(sourced.id)).source_locator, "Chapter 8, p. 254");

  const wrongRelease = await importCreatures([{
    ...sourced, reference: { source: { ...source, release: "5.2.0" } },
  }]);
  assert.equal(wrongRelease.status, 409);
  const { reference: omittedReference, ...oldFormat } = sourced;
  assert.ok(omittedReference);
  assert.equal((await importCreatures([oldFormat])).status, 200);
  assert.equal((await referenceRow(sourced.id)).source_release, "5.2.1");
  assert.equal((await referenceRow(sourced.id)).stat_block_json, stored.stat_block_json);

  const rejected = { ...sourced, id: "invalid-stat-block", size: "large" };
  assert.equal((await importCreatures([rejected])).status, 400);
  assert.equal(await mapAssets.head("creature-catalog/original/tokens/catalog/invalid-stat-block.png"), null);

  await db.prepare(`CREATE TRIGGER reject_reference_update BEFORE UPDATE ON creature_stat_blocks
    BEGIN SELECT RAISE(ABORT, 'reference write fixture'); END`).run();
  assert.equal((await importCreatures([{ ...sourced, defaultHp: 45, actions: [] }])).status, 500);
  assert.equal(await db.prepare("SELECT default_hp FROM creature_catalog WHERE id = ?")
    .bind(sourced.id).first("default_hp"), base.defaultHp);
  assert.equal(await db.prepare("SELECT name FROM combat_action_profiles WHERE creature_catalog_id = ?")
    .bind(sourced.id).first("name"), profile.name);

  const catalogPage = await worker.fetch(new Request("http://localhost/api/creatures?q=Clockwork%20Sentinel"), env, context);
  assert.equal(catalogPage.status, 200);
  const { items } = await catalogPage.json();
  assert.deepEqual(items.map(({ id }) => id), [base.id, sourced.id]);
  assert.ok(items.every((item) => !("reference" in item) && !("statBlock" in item)));
});

async function applyMigration(db, directory, name) {
  const sql = await readFile(new URL(name, directory), "utf8");
  for (const statement of sql.split("--> statement-breakpoint").map((value) => value.trim()).filter(Boolean)) {
    await db.prepare(statement).run();
  }
}
