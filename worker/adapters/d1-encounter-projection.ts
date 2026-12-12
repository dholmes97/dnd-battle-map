import { ACTION_SELECT, TOKEN_COLUMNS } from "./d1-columns.ts";
import { MAP_IMAGE_SELECT } from "../map-images.ts";
import { HANDOUT_MAX_PER_SCENARIO } from "../../shared/handout-domain.ts";
import {
  MAX_ANNOTATIONS_PER_ENCOUNTER, MAX_CAMPAIGN_CHARACTERS_PER_CAMPAIGN,
  MAX_EFFECTS_PER_ENCOUNTER, MAX_HANDOUT_ROWS_PER_ENCOUNTER,
  MAX_LOG_ENTRIES, MAX_MAP_IMAGES, MAX_TOKENS_PER_ENCOUNTER,
} from "../../shared/resource-limits.ts";
import { parseJournal } from "../commands/journal-commands.ts";
import type { CombatActionProfileRow, CombatRollRow, DamageProposalRow } from "../ports/combat-roll-repository.ts";
import type {
  ActionRow, AnnotationRow, ChatMessageRow, EffectRow, EncounterRow,
  HandoutRow, MapImageRow, ParticipantRow, TokenRow,
} from "../types.ts";
import { participantActions } from "./d1-history-repository.ts";
import { readBatch } from "./d1-read-batch.ts";

type Member = {
  identity_id: string; name: string; role: string; rules_release: string | null; score_method: string | null;
};

function members(db: D1Database, campaignId: string) {
  return db.prepare(
    `SELECT m.identity_id, i.display_name AS name, m.role, c.rules_release, c.score_method
     FROM campaign_memberships m JOIN identities i ON i.id = m.identity_id JOIN campaigns c ON c.id = m.campaign_id
     WHERE m.campaign_id = ? ORDER BY m.role, CASE WHEN m.role = 'dm' THEN m.created_at END,
       CASE WHEN m.role = 'dm' THEN m.id END, i.display_name`,
  ).bind(campaignId);
}

function tableInfo(rows: Member[]) {
  const owner = rows.find((member) => member.role === "dm");
  return {
    dm: owner?.name ?? "",
    players: rows.filter((member) => member.role === "player").map((member) => member.name),
    release: owner?.rules_release === "5.2.1" ? ("5.2.1" as const) : ("5.1" as const),
    starter: !!owner?.score_method,
  };
}

export async function readTable(db: D1Database, campaignId: string) {
  return tableInfo((await members(db, campaignId).all<Member>()).results);
}

export async function readProjection(
  db: D1Database,
  encounter: EncounterRow & { journal_json?: string | null },
  viewer: ParticipantRow,
) {
  const dm = viewer.role === "dm";
  const rows = await readBatch<{
    tokens: TokenRow;
    characterControllers: {
      character_id: string; hero_revision: number | null; beyond20_character_id: string | null;
      identity_id: string; display_name: string;
    };
    effects: EffectRow;
    annotations: AnnotationRow;
    recentChatMessages: ChatMessageRow;
    handouts: HandoutRow;
    mapImageRows: MapImageRow;
    history: ActionRow;
    actionRows: CombatActionProfileRow;
    rollRows: CombatRollRow & { participant_name: string };
    proposalRows: DamageProposalRow & { concentration_check_required: number };
    party: Member;
    rulings: { id: string; text: string; is_private: number };
  }>(db, {
    tokens: db.prepare(
      `SELECT hero_json, spell_cone_json, ${TOKEN_COLUMNS}
       FROM tokens WHERE encounter_id = ? ORDER BY name, id LIMIT ?`,
    ).bind(encounter.id, MAX_TOKENS_PER_ENCOUNTER),
    characterControllers: db.prepare(
      `SELECT cc.id AS character_id, json_extract(cc.hero_json,'$.revision') AS hero_revision,cc.beyond20_character_id, cm.identity_id, i.display_name
       FROM campaign_characters cc
       JOIN campaign_memberships cm ON cm.id = cc.controller_membership_id
       JOIN identities i ON i.id = cm.identity_id
       WHERE cc.campaign_id = ? AND cc.is_active = 1
       ORDER BY cc.sort_order, cc.id LIMIT ?`,
    ).bind(encounter.campaign_id, MAX_CAMPAIGN_CHARACTERS_PER_CAMPAIGN),
    effects: db.prepare(
      `SELECT id, token_id, name, effect_type, duration_rounds, expires_round,
              reminder_timing
       FROM effects WHERE encounter_id = ? ORDER BY created_at, id LIMIT ?`,
    ).bind(encounter.id, MAX_EFFECTS_PER_ENCOUNTER),
    annotations: db.prepare(
      `SELECT id, annotation_type, x, y, x2, y2, color, label, created_by,
              expires_at
       FROM annotations WHERE encounter_id = ? ORDER BY created_at, id LIMIT ?`,
    ).bind(encounter.id, MAX_ANNOTATIONS_PER_ENCOUNTER),
    recentChatMessages: db.prepare(
      `SELECT cm.id, cm.sender_name, cm.sender_role, cm.recipient_name, cm.body,
              cm.handout_id, cm.show_immediately, cm.created_at, h.title AS handout_title,
              h.width AS handout_width, h.height AS handout_height,
              h.updated_at AS handout_updated_at,
              h.deleted_at AS handout_deleted_at
       FROM chat_messages cm
       LEFT JOIN handouts h ON h.id = cm.handout_id
       WHERE cm.encounter_id = ?
         AND (? = 'dm' OR cm.recipient_name IS NULL OR cm.sender_name = ? OR cm.recipient_name = ?)
       ORDER BY cm.created_at DESC, cm.id DESC LIMIT 200`,
    ).bind(encounter.id, viewer.role, viewer.name, viewer.name),
    handouts: dm ? db.prepare(
      `SELECT h.id, h.title, h.display_key, h.thumbnail_key, h.mime_type,
              h.width, h.height, h.display_bytes, h.thumbnail_bytes,
              h.created_by, h.created_at, h.updated_at, h.deleted_at,
              COUNT(cm.id) AS message_count
       FROM handouts h
       LEFT JOIN chat_messages cm ON cm.handout_id = h.id
       WHERE h.encounter_id = ? AND h.deleted_at IS NULL
       GROUP BY h.id
       ORDER BY h.created_at DESC, h.id DESC LIMIT ?`,
    ).bind(encounter.id, Math.min(HANDOUT_MAX_PER_SCENARIO, MAX_HANDOUT_ROWS_PER_ENCOUNTER)) : null,
    actionRows: db.prepare(
      `${ACTION_SELECT}
       WHERE cap.is_enabled = 1 AND (
         cap.campaign_character_id IN (
           SELECT campaign_character_id FROM tokens WHERE encounter_id = ? AND campaign_character_id IS NOT NULL
         ) OR cap.creature_catalog_id IN (
           SELECT catalog_creature_id FROM tokens WHERE encounter_id = ? AND catalog_creature_id IS NOT NULL
         )
       )
       ORDER BY cap.sort_order, cap.name, cap.id LIMIT 200`,
    ).bind(encounter.id, encounter.id),
    rollRows: db.prepare(
      `SELECT r.*, p.name AS participant_name FROM combat_rolls r
       JOIN participants p ON p.id = r.participant_id
       WHERE r.encounter_id = ? ORDER BY r.created_at DESC, r.id DESC LIMIT 100`,
    ).bind(encounter.id),
    proposalRows: db.prepare(
      `SELECT dp.id, dp.encounter_id, dp.roll_id, dp.target_token_id, dp.status,
              dp.rolled_damage, dp.final_damage, dp.adjudication_method,
              dp.adjudicated_by_participant_id, dp.adjudication_note,
              dp.history_action_id, dp.created_at, dp.resolved_at,
              CASE WHEN json_extract(a.payload_json, '$.concentrationCheckRequired') = 1
                THEN 1 ELSE 0 END AS concentration_check_required
       FROM damage_proposals dp
       LEFT JOIN actions a ON a.id = dp.history_action_id AND a.encounter_id = dp.encounter_id
       WHERE dp.encounter_id = ?
       ORDER BY dp.created_at DESC, dp.id DESC LIMIT 100`,
    ).bind(encounter.id),
    history: participantActions(db, encounter.id, viewer.id),
    party: members(db, encounter.campaign_id),
    rulings: db.prepare(
      `SELECT id, text, is_private FROM campaign_rulings
       WHERE campaign_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`,
    ).bind(encounter.campaign_id, MAX_LOG_ENTRIES),
    mapImageRows: dm
      ? db.prepare(`${MAP_IMAGE_SELECT} WHERE is_active = 1 OR id = ? OR id = ?
          ORDER BY is_active DESC, name, id LIMIT ?`)
          .bind(encounter.active_map_image_id, encounter.draft_map_image_id, MAX_MAP_IMAGES)
      : encounter.active_map_image_id
        ? db.prepare(`${MAP_IMAGE_SELECT} WHERE id = ?`).bind(encounter.active_map_image_id)
        : null,
  });
  return {
    ...rows,
    dungeonMaster: rows.party.find((member) => member.role === "dm"),
    table: tableInfo(rows.party),
    journal: {
      ...parseJournal(encounter.journal_json ?? null),
      rulings: rows.rulings.map((r) => ({ id: r.id, text: r.text, private: !!r.is_private })),
    },
  };
}
