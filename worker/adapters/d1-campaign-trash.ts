import { CAMPAIGN_RETENTION_MS, type TrashedCampaign } from "../../shared/campaigns.ts";

export async function listCampaignTrash(db: D1Database, identityId: string, now: number) {
  const rows = await db.prepare(
    `SELECT c.id, c.name, c.slug, c.deleted_at AS deletedAt, c.deleted_at + ? AS expiresAt,
       (SELECT COUNT(*) FROM encounters e WHERE e.campaign_id = c.id) AS encounterCount
     FROM campaigns c JOIN campaign_memberships cm ON cm.campaign_id = c.id
     WHERE cm.identity_id = ? AND cm.role = 'dm' AND c.is_qa = 0 AND c.deleted_at > ?
     ORDER BY c.deleted_at DESC, c.id`,
  ).bind(CAMPAIGN_RETENTION_MS, identityId, now - CAMPAIGN_RETENTION_MS).all<TrashedCampaign>();
  return rows.results;
}

const dmOnly = `is_qa = 0 AND EXISTS (
  SELECT 1 FROM campaign_memberships m
  WHERE m.campaign_id = campaigns.id AND m.identity_id = ? AND m.role = 'dm'
)`;

export async function trashCampaign(
  db: D1Database, id: string, identityId: string, slug: string, name: string, now: number,
) {
  // Invalidate in-flight version assertions and old session secrets. Participant records
  // themselves are needed for combat history if the DM restores the campaign.
  const changed = `SELECT id FROM campaigns WHERE id = ? AND deleted_at = ? AND ${dmOnly}`;
  const [result] = await db.batch([
    db.prepare(`UPDATE campaigns SET deleted_at = ?, updated_at = ?
      WHERE id = ? AND slug = ? AND name = ? AND deleted_at IS NULL AND ${dmOnly}`)
      .bind(now, now, id, slug, name, identityId),
    db.prepare(`UPDATE encounters SET version = version + 1 WHERE campaign_id IN (${changed})`)
      .bind(id, now, identityId),
    db.prepare(`UPDATE participants SET session_secret = lower(hex(randomblob(24)))
      WHERE encounter_id IN (SELECT id FROM encounters WHERE campaign_id IN (${changed}))`)
      .bind(id, now, identityId),
  ]);
  return result.meta.changes === 1;
}

export async function restoreCampaign(
  db: D1Database, id: string, identityId: string, deletedAt: number, now: number,
) {
  const result = await db.prepare(`UPDATE campaigns SET deleted_at = NULL, updated_at = ?
    WHERE id = ? AND deleted_at = ? AND deleted_at > ? AND ${dmOnly}`)
    .bind(now, id, deletedAt, now - CAMPAIGN_RETENTION_MS, identityId).run();
  return result.meta.changes === 1;
}

// Run at most one permanent cleanup per campaign-list request. Recheck expiry
// inside the transaction, including on retries by concurrent Workers.
export async function purgeExpiredCampaign(db: D1Database, now: number) {
  const cutoff = now - CAMPAIGN_RETENTION_MS;
  const row = await db.prepare(`SELECT id FROM campaigns WHERE deleted_at <= ? AND is_qa = 0
    ORDER BY deleted_at, id LIMIT 1`).bind(cutoff).first<{ id: string }>();
  if (!row) return;
  const expired = "SELECT id FROM campaigns WHERE id = ? AND deleted_at <= ? AND is_qa = 0";
  const encounters = `SELECT id FROM encounters WHERE campaign_id IN (${expired})`;
  const enqueue = (key: "display_key" | "thumbnail_key") => db.prepare(
    `INSERT INTO storage_cleanup_outbox (object_key, reason, attempts, available_at, created_at)
     SELECT ${key}, 'campaign-expired', 0, ?, ? FROM handouts WHERE encounter_id IN (${encounters})
     ON CONFLICT(object_key) DO UPDATE SET reason = excluded.reason, available_at = excluded.available_at,
       completed_at = NULL, last_error = NULL`,
  ).bind(now, now, row.id, cutoff);
  await db.batch([
    enqueue("display_key"), enqueue("thumbnail_key"),
    // Combat rolls restrict token/participant deletion. Characters restrict membership deletion.
    db.prepare(`DELETE FROM combat_rolls WHERE encounter_id IN (${encounters})`).bind(row.id, cutoff),
    db.prepare(`DELETE FROM encounters WHERE campaign_id IN (${expired})`).bind(row.id, cutoff),
    db.prepare(`DELETE FROM campaign_characters WHERE campaign_id IN (${expired})`).bind(row.id, cutoff),
    db.prepare(`DELETE FROM campaigns WHERE id IN (${expired})`).bind(row.id, cutoff),
  ]);
}
