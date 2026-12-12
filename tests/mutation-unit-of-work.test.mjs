import assert from "node:assert/strict";
import test from "node:test";
import { withDatabase } from "./fixtures/d1.mjs";

import { createD1MutationUnitOfWork } from "../worker/adapters/d1-mutation-unit-of-work.ts";
import { MutationConflictError } from "../worker/ports/mutation-unit-of-work.ts";

test("one D1 unit of work commits mutation, version, and history together", async () => {
  await withDatabase(async (db) => {
    const encounter = await db.prepare("SELECT id, version FROM encounters LIMIT 1").first();
    const token = await db.prepare("SELECT id, hp FROM tokens WHERE encounter_id = ? ORDER BY id LIMIT 1")
      .bind(encounter.id).first();
    const beforeActions = await scalar(db, "SELECT COUNT(*) AS value FROM actions WHERE encounter_id = ?", encounter.id);
    const unit = createD1MutationUnitOfWork(db);
    await unit.database.prepare("UPDATE tokens SET hp = ? WHERE id = ? AND encounter_id = ?")
      .bind(7, token.id, encounter.id).run();
    assert.equal(await scalar(db, "SELECT hp AS value FROM tokens WHERE id = ?", token.id), token.hp);
    await unit.commit({
      encounterId: encounter.id,
      expectedVersion: encounter.version,
      participantId: "atomic-test",
      actionType: "hp_changed",
      actionPayload: { tokenId: token.id, from: token.hp, to: 7 },
      now: 1_900_000_000_000,
    });
    assert.equal(await scalar(db, "SELECT hp AS value FROM tokens WHERE id = ?", token.id), 7);
    assert.equal(await scalar(db, "SELECT version AS value FROM encounters WHERE id = ?", encounter.id), encounter.version + 1);
    assert.equal(await scalar(db, "SELECT COUNT(*) AS value FROM actions WHERE encounter_id = ?", encounter.id), beforeActions + 1);
    assert.equal(await scalar(db, "SELECT COUNT(*) AS value FROM mutation_assertions", undefined), 0);
  });
});

test("a failure at the final statement boundary rolls the whole D1 commit back", async () => {
  await withDatabase(async (db) => {
    const encounter = await db.prepare("SELECT id, version FROM encounters LIMIT 1").first();
    const token = await db.prepare("SELECT id, hp FROM tokens WHERE encounter_id = ? ORDER BY id LIMIT 1")
      .bind(encounter.id).first();
    const beforeActions = await scalar(db, "SELECT COUNT(*) AS value FROM actions WHERE encounter_id = ?", encounter.id);
    const unit = createD1MutationUnitOfWork(db);
    await unit.database.prepare("UPDATE tokens SET hp = ? WHERE id = ?").bind(1, token.id).run();
    await unit.database.prepare("INSERT INTO actions (id) VALUES (?)").bind("invalid-row").run();
    await assert.rejects(unit.commit({
      encounterId: encounter.id,
      expectedVersion: encounter.version,
      participantId: "atomic-test",
      actionType: "hp_changed",
      actionPayload: {},
      now: 1_900_000_000_001,
    }));
    assert.equal(await scalar(db, "SELECT hp AS value FROM tokens WHERE id = ?", token.id), token.hp);
    assert.equal(await scalar(db, "SELECT version AS value FROM encounters WHERE id = ?", encounter.id), encounter.version);
    assert.equal(await scalar(db, "SELECT COUNT(*) AS value FROM actions WHERE encounter_id = ?", encounter.id), beforeActions);
  });
});

test("the optimistic version guard rejects stale writers without partial state", async () => {
  await withDatabase(async (db) => {
    const encounter = await db.prepare("SELECT id, version FROM encounters LIMIT 1").first();
    const token = await db.prepare("SELECT id, hp FROM tokens WHERE encounter_id = ? ORDER BY id LIMIT 1")
      .bind(encounter.id).first();
    const unit = createD1MutationUnitOfWork(db);
    await unit.database.prepare("UPDATE tokens SET hp = ? WHERE id = ?").bind(2, token.id).run();
    await db.prepare("UPDATE encounters SET version = version + 1 WHERE id = ?").bind(encounter.id).run();
    await assert.rejects(unit.commit({
      encounterId: encounter.id,
      expectedVersion: encounter.version,
      participantId: "atomic-test",
      actionType: "hp_changed",
      now: 1_900_000_000_002,
    }), MutationConflictError);
    assert.equal(await scalar(db, "SELECT hp AS value FROM tokens WHERE id = ?", token.id), token.hp);
    assert.equal(await scalar(db, "SELECT COUNT(*) AS value FROM mutation_assertions", undefined), 0);
  });
});

test("only a single intervening move of another token can share the starting version", async () => {
  await withDatabase(async (db) => {
    const { id, version } = await db.prepare("SELECT id, version FROM encounters WHERE code = 'EMBER-KEEP'").first();
    const { results: [a, b, c] } = await db.prepare("SELECT id, x FROM tokens WHERE encounter_id = ? LIMIT 3").bind(id).all();
    async function move(token, x, expectedVersion) {
      const unit = createD1MutationUnitOfWork(db);
      await unit.database.prepare("UPDATE tokens SET x = ? WHERE id = ?").bind(x, token.id).run();
      await unit.commit({
        encounterId: id, expectedVersion, participantId: "atomic-test", actionType: "token_moved",
        actionPayload: { tokenId: token.id }, now: 1_900_000_000_000,
      });
    }
    await move(a, 1, version);
    await assert.rejects(move(a, 2, version), MutationConflictError);
    await move(b, 3, version);
    await assert.rejects(move(c, 4, version), MutationConflictError);
    await assert.rejects(move(b, 5, version + 1), MutationConflictError);
    await createD1MutationUnitOfWork(db).commit({ encounterId: id, expectedVersion: version + 2, now: 1_900_000_000_001 });
    await assert.rejects(move(c, 6, version + 2), MutationConflictError);
    for (const [token, x] of [[a, 1], [b, 3], [c, c.x]]) {
      assert.equal(await scalar(db, "SELECT x AS value FROM tokens WHERE id = ?", token.id), x);
    }
    assert.equal(await scalar(db, "SELECT version AS value FROM encounters WHERE id = ?", id), version + 3);
  });
});

async function scalar(db, sql, binding) {
  const statement = binding === undefined ? db.prepare(sql) : db.prepare(sql).bind(binding);
  return (await statement.first()).value;
}
