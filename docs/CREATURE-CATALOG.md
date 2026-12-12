# Creature catalog

Each catalog record is ready to place without setup: name, family/type, size, average HP, hit dice, armor class, challenge rating, and walk/fly/swim/climb/burrow speeds. Placing a creature initializes current and maximum HP to its average HP.

The catalog draws from Wizards’ System Reference Documents, four Kobold Press bestiaries, and project and campaign material. Some creatures were added through scenario provisioning. Token art was generated for this project, with some early designs grounded in campaign references. Catalog artwork must not reproduce published monster illustrations. The [creature library provenance audit](first-session-research/CREATURE-LIBRARY-PROVENANCE.md) records the source inventory, licensing scope, and attribution gaps.

This work includes material from the System Reference Document 5.1/5.2 by Wizards of the Coast LLC, available under the [Creative Commons Attribution 4.0 International License](https://creativecommons.org/licenses/by/4.0/legalcode).

Production imports use `scripts/import-creature-batch.mjs`, one to ten creatures per manifest. `CATALOG_IMPORT_TOKEN` is a Sites secret and must never be written to the repository.

## Stat blocks and source credits

Migration 0051 adds `creature_stat_blocks`, an optional companion row keyed by the existing catalog ID. Legacy rows work without a companion. To submit one, add a `reference` object to a creature in the ordinary batch manifest.

- **`reference.source`** requires `rulesFamily`, `title`, `license`, and at least one of `url` or `locator`. It also accepts `release`, `publisher`, `attribution`, and `adaptationNotes`. Use an exact release such as `5.2.1` for a full block. A source-only entry can omit an unverified release or set it to null. Use the publisher’s notice for the source identified in that record. [Wizards SRD releases and credits](https://www.dndbeyond.com/srd)
- **`reference.statBlock`** is optional. Format version 1 requires `formatVersion: 1`, `alignment`, and `abilities` with `str`, `dex`, `con`, `int`, `wis`, and `cha`. Each ability has `score`, `modifier`, and `save` integers. Use `rulesFamily: "5e-2024"` for an SRD 5.2.1 block and supply `initiative` as `{ modifier, score }`. The format supports proficiency bonus, XP and lair XP, size options, tags, skills, senses, languages, defenses, gear, and qualifiers on AC, HP, and speed. [Typed format and validation](../shared/creature-stat-block.ts)
- **Traits and action sections** use arrays of `{ name, text, usage? }`. Preserve recharge, trigger, targeting, save, and spellcasting details in the text. There are separate fields for traits, actions, bonus actions, reactions, legendary actions, lair actions, and regional effects. The full reference is available in D1. Executable attack profiles still use the manifest’s top-level `actions` field. [Example import fixture](../tests/creature-reference-import.test.mjs)

Use one catalog ID per materially different creature definition. Once a full block exists, imports of a different source release require a distinct ID. A legacy import can omit `reference`, and an import of credits for the same source can omit `statBlock`. Both preserve any full block already saved. The catalog row, supplied reference, and supplied combat profiles commit together in D1 for each creature.

### Initial source backfill

Migration 0052 prepares source-only records for 985 active entries using the two historical catalog manifests and two reviewed scenario provisioning records. It matches the stored catalog ID and name and inserts only when a companion record is missing. The 17 original seed entries need individual source review. A blank release denotes an unverified version. For example, the 52 Open5e revised entries identify the SRD 5.2 family, and the exact patch is still unknown.

The recorded license describes the upstream source. Each Kobold Press book’s Product Identity exclusions and required notices still need review for the specific material being reused. `LicenseRef-Unverified` flags records whose reuse grant has not been established. The [migration](../drizzle/0052_backfill_creature_sources.sql) records the source mapping and review notes.

## Retiring original catalog PNGs

Original catalog PNGs may be retired only through an exact manifest created from
a verified production backup and the complete WebP conversion manifest:

```bash
npm run catalog:plan-png-retirement -- \
  "/absolute/path/to/verified-backup" \
  .working/creature-display-webp-v1/manifest.json \
  catalog/retirement-manifests/creature-original-png-v1.json
```

The generator verifies the backup first, then requires every candidate to have
matching catalog metadata, a versioned D1 display-variant row, matching PNG and
WebP checksums in R2, and decodable image bytes. The resulting manifest permits
only `creature-catalog/original/**.png`; creature thumbnails, provisioned
creatures, maps, and handouts are protected namespaces.

Before any production deletion, prove the selected snapshot can restore the
entire manifest into a new disposable directory path:

```bash
npm run catalog:test-png-restoration -- \
  "/absolute/path/to/verified-backup" \
  catalog/retirement-manifests/creature-original-png-v1.json \
  "/absolute/path/to/new-restore-target"
```

The restore target path must not exist. The test refuses a different backup,
unsafe keys, checksum drift, or invalid PNG bytes. `RESTORE-COMPLETE.json` is written
only after every restored object is re-hashed successfully. This command does
not mutate production R2.

## Executing the reviewed retirement

The bounded `/api/admin/creature-png-retirement` maintenance endpoint accepts
only the compiled retirement manifest digest and fixed ten-creature batches
0–99. It requires a dedicated `CREATURE_PNG_RETIREMENT_TOKEN` and a future
`CREATURE_PNG_RETIREMENT_EXPIRES_AT`; backup, catalog-import, and participant
credentials never authorize deletion. Keep the temporary secret in Keychain
service `dnd-battle-map-png-retirement`, account `dnd-battle-map`, and disable it
when cleanup finishes.

The endpoint checks catalog/variant rows, thumbnails, original and replacement
checksums, and image formats before any deletion. It shares both catalog-writer
locks, writes a durable R2 intent before deletion, verifies absence afterward,
and writes completion receipts under `maintenance/creature-png-retirement-v1/`.
Retries resume the same fixed batch; later batches require the preceding batch's
completion. No campaign, encounter, token, or catalog rows are changed.

Reviewed legacy PNG URLs redirect to their WebP replacements. Thumbnail routes
retain their PNG thumbnails but cannot regenerate or fall back to a retired
original. Unlisted and provisioned creature assets retain their existing behavior.

After verified backup and local restoration, run a dry run followed by the canary:

```bash
node scripts/retire-creature-pngs.mjs
node scripts/retire-creature-pngs.mjs --apply
```

The client defaults to batch zero and records local receipts. It checks and
decodes every WebP through its legacy URL and every thumbnail after each batch.
Only after reviewing the canary, continue with `--apply --from 1 --through 99`.
Stop on any failed check and inspect receipts before resuming. Restoration means
re-uploading only the exact missing originals from the verified snapshot under
their original keys; never roll back current D1 data for an image-only recovery.

### Completed 2026-09-07

All 1,000 manifest-listed original PNGs were deleted in 100 ten-object batches.
The canary rendered in Chromium and WebKit; every batch's WebP checksum, legacy
URL delivery, and thumbnail decoding passed. The final R2 inventory confirmed
all 1,000 WebPs and every other pre-existing non-target object (2,040 total) were
unchanged. Total storage fell from 1,584,470,415 to 265,436,584 bytes, including
440,257 bytes of durable batch receipts. Net space reclaimed: 1,319,033,831 bytes.

The August 30 snapshot was independently reverified and all 1,000 PNGs restored
and checked locally before deletion. The temporary cleanup environment keys
were removed, the same application version redeployed, and the old credential
was confirmed rejected with HTTP 401. The final machine-readable record is
`catalog/retirement-manifests/creature-original-png-v1-completion.json`; detailed
local execution and browser receipts are in `.working/png-retirement-2026-09-07/`.
