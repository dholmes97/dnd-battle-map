import type { CreatureReference } from "../../shared/creature-stat-block.ts";

export async function findStoredCreatureBlockSources(db: D1Database, creatureIds: string[]) {
  const { results } = await db.prepare(
    `SELECT creature_catalog_id, rules_family, source_release, source_title
       FROM creature_stat_blocks
      WHERE stat_block_json IS NOT NULL
        AND creature_catalog_id IN (${creatureIds.map(() => "?").join(", ")})`,
  ).bind(...creatureIds).all<{
    creature_catalog_id: string;
    rules_family: string;
    source_release: string;
    source_title: string;
  }>();
  return new Map(results.map((row) => [row.creature_catalog_id, row]));
}

export function prepareCreatureReferenceUpsert(
  db: D1Database,
  creatureId: string,
  { source, statBlock }: CreatureReference,
  now: number,
): D1PreparedStatement {
  return db.prepare(
    `INSERT INTO creature_stat_blocks (
       creature_catalog_id, rules_family, source_release, source_title, source_publisher,
       source_url, source_locator, license, attribution, adaptation_notes, stat_block_json,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(creature_catalog_id) DO UPDATE SET
       rules_family = excluded.rules_family,
       source_release = excluded.source_release,
       source_title = excluded.source_title,
       source_publisher = excluded.source_publisher,
       source_url = excluded.source_url,
       source_locator = excluded.source_locator,
       license = excluded.license,
       attribution = excluded.attribution,
       adaptation_notes = excluded.adaptation_notes,
       stat_block_json = COALESCE(excluded.stat_block_json, creature_stat_blocks.stat_block_json),
       updated_at = excluded.updated_at`,
  ).bind(
    creatureId, source.rulesFamily, source.release ?? null, source.title, source.publisher ?? null,
    source.url ?? null, source.locator ?? null, source.license, source.attribution ?? null,
    source.adaptationNotes ?? null, statBlock ? JSON.stringify(statBlock) : null, now, now,
  );
}
