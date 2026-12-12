import {
  answerCheck,
  appendCheck,
  checkMath,
  emptyJournal,
  adjustResources,
  type Journal,
} from "../../shared/journal.ts";
import { MAX_JOURNAL_BYTES, MAX_LOG_ENTRIES } from "../../shared/resource-limits.ts";
import { sheet } from "../../shared/hero.ts";
import { commandError, type CommandContext, type CommandOutcome } from "./types.ts";

export async function readTable(db: D1Database, campaign: string) {
  const rows = await db
    .prepare(
      `SELECT i.display_name AS name,m.role,c.rules_release,c.score_method
    FROM campaign_memberships m JOIN identities i ON i.id=m.identity_id JOIN campaigns c ON c.id=m.campaign_id
    WHERE m.campaign_id=? ORDER BY i.display_name`,
    )
    .bind(campaign)
    .all<{ name: string; role: string; rules_release: string | null; score_method: string | null }>();
  const owner = rows.results.find((r) => r.role === "dm");
  return {
    dm: owner?.name ?? "",
    players: rows.results.filter((r) => r.role === "player").map((r) => r.name),
    release: owner?.rules_release === "5.2.1" ? ("5.2.1" as const) : ("5.1" as const),
    starter: !!owner?.score_method,
  };
}
export async function readJournal(db: D1Database, encounterId: string): Promise<Journal> {
  const row = await db
    .prepare("SELECT journal_json FROM encounters WHERE id=?")
    .bind(encounterId)
    .first<{ journal_json: string | null }>();
  return row?.journal_json ? JSON.parse(row.journal_json) : emptyJournal();
}

export async function readTableJournal(
  db: D1Database,
  encounterId: string,
  campaignId: string,
): Promise<Journal> {
  const journal = await readJournal(db, encounterId);
  const entries = await db
    .prepare(
      "SELECT id,text,is_private FROM campaign_rulings WHERE campaign_id=? ORDER BY created_at DESC,rowid DESC LIMIT ?",
    )
    .bind(campaignId, MAX_LOG_ENTRIES)
    .all<{ id: string; text: string; is_private: number }>();
  return {
    ...journal,
    rulings: entries.results.map((r) => ({ id: r.id, text: r.text, private: !!r.is_private })),
  };
}

export async function journalCommand(
  { participant, encounter, services, payload, now }: CommandContext<"journal">,
  db: D1Database,
  die: () => number,
): Promise<CommandOutcome> {
  const dm = participant.role === "dm",
    e = payload.event;
  const denied = commandError("You cannot make this change.", 403);
  if (!dm && e.type !== "answer" && e.type !== "resource" && e.type !== "rest") return denied;
  let j = await readJournal(db, encounter.id);
  if (e.type === "plan") {
    if ((j.plan?.revision ?? 0) !== e.plan.revision)
      return commandError("This plan has changed. Load the saved version first.", 409);
    j.plan = { ...e.plan, revision: e.plan.revision + 1 };
  } else if (e.type === "ruling") {
    await db
      .prepare("INSERT INTO campaign_rulings(id,campaign_id,text,is_private,created_at) VALUES(?,?,?,?,?)")
      .bind(services.createId(), encounter.campaignId, e.text, +e.private, now)
      .run();
    await db
      .prepare(
        `DELETE FROM campaign_rulings WHERE campaign_id=? AND id NOT IN
      (SELECT id FROM campaign_rulings WHERE campaign_id=? ORDER BY created_at DESC,rowid DESC LIMIT ?)`,
      )
      .bind(encounter.campaignId, encounter.campaignId, MAX_LOG_ENTRIES)
      .run();
    await db
      .prepare("UPDATE encounters SET version=version+1 WHERE campaign_id=? AND id<>?")
      .bind(encounter.campaignId, encounter.id)
      .run();
    await services.commit(null);
    return { payload: { state: await services.loadState() } };
  } else if (e.type === "close") {
    const c = j.checks.find((r) => r.id === e.id);
    if (!c) return commandError("Check unavailable.", 404);
    c.resolved = true;
  } else {
    // Reuse the same ownership and visibility decision as the live map.
    const state = await services.loadState();
    const check = e.type === "answer" ? j.checks.find((r) => r.id === e.id) : undefined;
    const id = e.type === "answer" ? check?.tokenId : e.tokenId;
    const token = state?.tokens.find((t) => t.id === id);
    if (!state || !token || (!dm && !token.controlledByViewer) || token.kind === "spell-effect")
      return denied;
    if (e.type === "request") {
      const { test, mode, private: isPrivate, dc, reveal, reason, tokenId } = e;
      const checks = appendCheck(j.checks, {
        test,
        mode,
        private: isPrivate,
        dc,
        reveal,
        reason,
        tokenId,
        ...checkMath(token.hero, e.test, e.modifier, token.catalogCreatureId),
        id: services.createId(),
        name: token.name,
        dice: [],
        manual: false,
        total: null,
      });
      if (!checks) return commandError("Resolve a check before requesting another.", 409);
      j.checks = checks;
    } else if (e.type === "answer") {
      if (!check || check.resolved) return denied;
      if (check.total !== null) return { payload: { state } };
      const answered = answerCheck(check, e.manual, die);
      if (!answered) return commandError("Enter one d20, or two for advantage or disadvantage.", 400);
      Object.assign(check, answered);
    } else if (e.type === "refresh") {
      if (encounter.status !== "setup" || !token.hero || !token.campaignCharacterId) return denied;
      if (
        j.checks.some((c) => c.tokenId === token.id && !c.resolved && c.total === null) ||
        state.damageProposals.some((p) => p.status === "pending") ||
        state.combatRolls.some((r) => r.canReleaseOutcome || r.canRollDamage)
      )
        return commandError("Finish pending rolls before importing sheets.", 409);
      const current = await db
        .prepare(
          `SELECT hero_json,art_asset FROM campaign_characters
        WHERE id=? AND campaign_id=? AND is_active=1`,
        )
        .bind(token.campaignCharacterId, encounter.campaignId)
        .first<{ hero_json: string; art_asset: string }>();
      if (!current?.hero_json) return denied;
      const h = JSON.parse(current.hero_json);
      if (h.revision === token.hero.revision) return commandError("This sheet is already current.", 409);
      const s = sheet(h);
      await db
        .prepare(
          `UPDATE tokens SET name=?,hero_json=?,hp=?,max_hp=?,temporary_hp=0,armor_class=?,size=?,speed=?,climb_speed=?,art_asset=?,updated_at=?
        WHERE id=? AND encounter_id=?`,
        )
        .bind(
          h.name,
          current.hero_json,
          s.maxHp,
          s.maxHp,
          s.ac,
          s.size,
          s.speed,
          h.career === "Rogue" && h.level === 3 ? s.speed : null,
          current.art_asset,
          now,
          token.id,
          encounter.id,
        )
        .run();
      delete j.spent[token.id];
    } else {
      if (!token.hero || (e.type === "resource" && !sheet(token.hero).resources[e.index])) return denied;
      const active = new Set(state.tokens.filter((t) => t.hero).map((t) => t.id));
      if (dm) for (const key of Object.keys(j.spent)) if (!active.has(key)) delete j.spent[key];
      j = adjustResources(j, e, token.hero);
    }
  }
  const encoded = JSON.stringify(j);
  if (new TextEncoder().encode(encoded).length > MAX_JOURNAL_BYTES)
    return commandError("Journal full. Shorten your notes.", 409);
  await db.prepare("UPDATE encounters SET journal_json=? WHERE id=?").bind(encoded, encounter.id).run();
  await services.commit(null);
  return { payload: { state: await services.loadState() } };
}
