import { TOKEN_COLUMNS } from "./d1-columns.ts";
import type { InitiativeCombatRepository, InitiativeToken } from "../ports/initiative-combat-repository.ts";
import type { TokenRow } from "../types.ts";
import { MAX_INITIATIVE_GROUP_TOKENS, MAX_TOKENS_PER_ENCOUNTER } from "../../shared/resource-limits.ts";
import { cleanId } from "../../shared/input.ts";
import { initiativeOrder } from "../initiative-order.ts";

// The leader groups are bounded by the encounter token limit. A single update
// also clears unassigned slots and makes summons inherit their leader's order.
function assignOrders(db: D1Database, encounterId: string, groups: string[][], now: number, reset = false) {
  return db.prepare(
    `WITH slots AS (
       SELECT member.value AS leader, slot.key AS position
       FROM json_each(?) AS slot, json_each(slot.value) AS member
     )
     UPDATE tokens SET initiative_order = (
       SELECT position FROM slots WHERE leader = COALESCE(tokens.summoner_token_id, tokens.id)
     ), ${reset ? RESET_TURN : ""} updated_at = ? WHERE encounter_id = ?`,
  ).bind(JSON.stringify(groups), now, encounterId);
}

const RESET_TURN = "turn_complete = 0, movement_used = 0, movement_origin_x = NULL, movement_origin_y = NULL,";

export function createD1InitiativeCombatRepository(db: D1Database): InitiativeCombatRepository {
  const editInitiative = (encounterId: string, ids: string[], value: number | null, groupId: string | null, now: number) =>
    db.prepare(
      `UPDATE tokens SET initiative = ?, initiative_group_id = ?, initiative_order = NULL,
       ${RESET_TURN} updated_at = ? WHERE encounter_id = ? AND id IN (SELECT value FROM json_each(?))`,
    ).bind(value, groupId, now, encounterId, JSON.stringify(ids));

  const repository: InitiativeCombatRepository = {
    async findToken(encounterId, tokenId) {
      return await db.prepare(
        `SELECT ${TOKEN_COLUMNS} FROM tokens WHERE id = ? AND encounter_id = ?`,
      ).bind(tokenId, encounterId).first<TokenRow>() ?? null;
    },
    async activeLeaderIds(encounterId, activeOrder) {
      if (activeOrder === null) return [];
      const rows = await db.prepare(
         `SELECT DISTINCT CASE WHEN summoner_token_id IS NULL THEN id ELSE summoner_token_id END AS id
         FROM tokens WHERE encounter_id = ? AND initiative_order = ? LIMIT ?`,
      ).bind(encounterId, activeOrder, MAX_TOKENS_PER_ENCOUNTER).all<{ id: string }>();
      return rows.results.map((row) => row.id);
    },
    async listInitiativeTokens(encounterId) {
      const rows = await db.prepare(
        `SELECT id, name, initiative, initiative_group_id, summoner_token_id
         FROM tokens WHERE encounter_id = ? ORDER BY name, id LIMIT ?`,
      ).bind(encounterId, MAX_TOKENS_PER_ENCOUNTER).all<InitiativeToken>();
      return rows.results;
    },
    async setInitiative(encounterId, tokenId, initiative, now) {
      await editInitiative(encounterId, [tokenId], initiative, null, now).run();
    },
    async setInitiativeGroup(encounterId, tokenIds, initiative, groupId, now) {
      await editInitiative(encounterId, tokenIds, initiative, groupId, now).run();
    },
    async rebuildOrders(encounterId, groups, activeOrder, now) {
      await db.batch([
        assignOrders(db, encounterId, groups, now),
        db.prepare(
          "UPDATE encounters SET active_initiative_order = ?, updated_at = ? WHERE id = ?",
        ).bind(groups.length ? activeOrder : null, now, encounterId),
      ]);
    },
    async startCombat(encounterId, groups, now) {
      await db.batch([
        assignOrders(db, encounterId, groups, now, true),
        db.prepare(
          `UPDATE encounters SET status = 'active', current_round = 1,
           active_initiative_order = 0, updated_at = ? WHERE id = ?`,
        ).bind(now, encounterId),
      ]);
    },
    async completeOrder(encounterId, order, now) {
      await db.prepare(
        "UPDATE tokens SET turn_complete = 1, updated_at = ? WHERE encounter_id = ? AND initiative_order = ?",
      ).bind(now, encounterId, order).run();
    },
    async listOrders(encounterId) {
      const rows = await db.prepare(
         `SELECT DISTINCT initiative_order FROM tokens
         WHERE encounter_id = ? AND initiative_order IS NOT NULL ORDER BY initiative_order LIMIT ?`,
      ).bind(encounterId, MAX_TOKENS_PER_ENCOUNTER).all<{ initiative_order: number }>();
      return rows.results.map((row) => row.initiative_order);
    },
    async exitCombat(encounterId, now) {
      await db.prepare(
        `UPDATE encounters SET status = 'setup', current_round = 0,
         active_initiative_order = NULL, updated_at = ? WHERE id = ?`,
      ).bind(now, encounterId).run();
    },
    async enterTurn(encounterId, round, order, now) {
      await db.batch([
        db.prepare(
          `UPDATE tokens SET ${RESET_TURN} updated_at = ?
           WHERE encounter_id = ? AND initiative_order = ?`,
        ).bind(now, encounterId, order),
        db.prepare(
          `UPDATE encounters SET current_round = ?, active_initiative_order = ?,
           updated_at = ? WHERE id = ?`,
        ).bind(round, order, now, encounterId),
      ]);
    },
    async orderExists(encounterId, order) {
      return Boolean(await db.prepare(
        "SELECT 1 AS found FROM tokens WHERE encounter_id = ? AND initiative_order = ? LIMIT 1",
      ).bind(encounterId, order).first());
    },
    async correctTurn(encounterId, round, order, now) {
      await db.batch([
        db.prepare(
          `UPDATE encounters SET status = 'active', current_round = ?,
           active_initiative_order = ?, updated_at = ? WHERE id = ?`,
        ).bind(round, order, now, encounterId),
        db.prepare(
          `UPDATE tokens SET ${RESET_TURN} updated_at = ?
           WHERE encounter_id = ? AND initiative_order = ?`,
        ).bind(now, encounterId, order),
      ]);
    },
    async replayHistoryAction({ actionType, payload, encounterId, direction, now, activeLeaderIds }) {
      const grouped = actionType === "initiative_group_set";
      if (!grouped && actionType !== "initiative_set") return 0;
      const members = grouped ? payload.members : [payload];
      if (!Array.isArray(members) || !members.length || members.length > MAX_INITIATIVE_GROUP_TOKENS) return 0;
      const tokens = await repository.listInitiativeTokens(encounterId);
      const byId = new Map(tokens.map((token) => [token.id, token]));
      const groupId = grouped ? cleanId(payload.groupId) : null;
      const undo = direction === "undo";
      const updates: D1PreparedStatement[] = [];
      for (const member of members) {
        const row = byId.get(cleanId(member.tokenId));
        const expected = undo ? payload.to : member.from ?? null;
        const expectedGroup = undo ? groupId : member.fromGroupId ?? null;
        if (!row || row.initiative !== expected || row.initiative_group_id !== expectedGroup) return 0;
        row.initiative = (undo ? member.from : payload.to) as number | null;
        row.initiative_group_id = undo ? member.fromGroupId ?? null : groupId;
        updates.push(editInitiative(encounterId, [row.id], row.initiative, row.initiative_group_id, now));
      }
      await db.batch(updates);
      if (activeLeaderIds?.length) {
        const { groups, activeOrder } = initiativeOrder(tokens, activeLeaderIds);
        await repository.rebuildOrders(encounterId, groups, activeOrder, now);
      }
      return updates.length;
    },
  };
  return repository;
}
