# Creature library sources and licensing

Reviewed November 28, 2026. The existing library is a mix of Wizards SRD material, Kobold Press bestiaries, project and campaign variants, and later scenario imports. **Use Wizards’ SRD 5.2.1 under CC BY 4.0 for the beginner experience.** The legacy catalog still needs a source-by-source review if we continue sharing its third-party material, expand access, or include it in exports. [Wizards SRD releases and FAQ](https://www.dndbeyond.com/srd) · [CC BY 4.0 legal code](https://creativecommons.org/licenses/by/4.0/legalcode) · [OGL 1.0a text](https://koboldpress.com/open-game-license-version-1-0a/)

The [Creative Commons alternatives review](CC-CREATURE-ALTERNATIVES.md) recommends an SRD 5.1 CC pack for campaigns using 2014 rules and identifies practical replacements for the OGL-sourced roster.

## What is in the library

The November 9, 2026 production backup had **1,002 active creatures**. All 1,000 baseline IDs reconciled to the seed and two checked-in manifests. The other two matched retained scenario provisioning records. I verified the backup manifest and SQLite checksum and checked database integrity before reading the snapshot. The inventory counts are as of that backup. [Seed data](../../shared/creature-library.ts) · [Seed migration](../../drizzle/0017_blushing_moondragon.sql) · [Original additions](../../catalog/creatures.json) · [Expansion manifest](../../catalog/creatures-expansion-1000.json)

A November 28 follow-up reproduced the original HTTP 403 as Cloudflare error 1010 with Python’s default HTTP client. Curl retrieved a live catalog page, and the Sites database viewer read a row directly from production `DB.creature_catalog`. Those checks verified access. [Production operations](../../README.md#production-operations) · [Cloudflare error 1010](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1010/)

## Source assignment

The November 28 live catalog contained 1,002 active entries. All 983 manifest entries matched their live names, sizes, HP, AC, CR, Hit Dice, and speeds. Production had zero companion rows when checked. [Migration 0052](../../drizzle/0052_backfill_creature_sources.sql) prepares 985 missing reference records from the two manifests and the reviewed Bell Warden and Beholder provisioning records. It preserves existing references and leaves 17 seed entries for a separate review.

| Records prepared | Source assignment |
| ---: | --- |
| 329 | Wizards SRD 5.1, 2014 rules, CC BY 4.0 |
| 52 | Wizards SRD 5.2 family, 2024 rules, CC BY 4.0, exact patch unknown |
| 448 | Four Kobold Press books with the evidenced book edition and source-level OGL 1.0a |
| 154 | Project and campaign catalog origins, exact release and reuse permissions unverified |
| 2 | DM-authored Bell Warden and 2014 *Monster Manual* Beholder via AideDD, with reuse permissions unverified |

The records capture placement-data provenance. The book-level license fields identify the source terms. Specific names, actions, and token images still need individual review.

Sites release 160 applied migration 0052 on November 28, 2026. Before publishing, the production backup verifier checked 6,279 D1 rows and 2,143 R2 objects. After publishing, the live migration ledger included 0052 and all 985 companion records matched the migration rehearsal. Production counts matched the backup for 1,002 catalog creatures, 56 tokens, 1,152 combat action profiles, and 1,000 art variants. [Release commit](https://github.com/dholmes97/dnd-battle-map/commit/1b1d54a2eb5d71e59345dbd10f9709941291865a)

## Original source inventory

| Entries | What supplied them | What the source establishes |
| ---: | --- | --- |
| 17 | Initial project seed | Legacy-style creatures and campaign variants, with no entry-level source or license in the seed. [Seed data](../../shared/creature-library.ts) |
| 329 | Wizards SRD 5.1 via the 5e Bits 2014 monsters endpoint | The original build labels these SRD 5.1. Wizards offers both CC BY 4.0 and OGL 1.0a for its 5.1 release. Check reused fields against the publisher’s edition. [Original build](../../scripts/build-creature-catalog.mjs) · [Wizards SRD 5.1 CC release](https://media.dndbeyond.com/compendium-images/srd/5.1/SRD_CC_v5.1.pdf) |
| 154 | 144 project-written archetype variants and 10 entries marked campaign-original | The manifest and builder record this provenance. Review recognizable names, concepts, and visual references before publishing individual entries. [Original additions](../../catalog/creatures.json) · [Original build](../../scripts/build-creature-catalog.mjs) |
| 52 | Wizards SRD 5.2 family via Open5e v2, document `srd-2024` | The import identifies the revised rules family. The captured Open5e document name says SRD 5.2, and the exact patch version is unconfirmed. Check against the 5.2.1 PDF before teaching or rolling from an entry. [Expansion manifest](../../catalog/creatures-expansion-1000.json) · [Open5e API docs](https://open5e.com/api-docs/) · [Wizards SRD 5.2.1](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf) |
| 112 | Kobold Press *Creature Codex* (2018), Open5e `ccdx` | Publisher’s OGL 1.0a declaration applies within its Open Game Content designation. [Book’s license declaration](https://d1vzi28wh99zvq.cloudfront.net/pdf_previews/252157-sample.pdf) |
| 112 | Kobold Press *Tome of Beasts 1, 2023 Edition*, Open5e `tob-2023` | OGL 1.0a, with that edition’s own Open Game Content designation and Product Identity exceptions. [Book’s license declaration](https://d1vzi28wh99zvq.cloudfront.net/pdf_previews/190499-sample.pdf) |
| 112 | Kobold Press *Tome of Beasts 2* (2020), Open5e `tob2` | OGL 1.0a for the original 2020 title. [Publisher edition page](https://koboldpress.com/kpstore/product/tome-of-beasts-2-for-5th-edition/) · [Book’s license declaration](https://anyflip.com/tkzwp/geak/basic) · [Open5e source record](https://raw.githubusercontent.com/open5e/open5e-api/staging/data/v1/tob2/Document.json) |
| 112 | Kobold Press *Tome of Beasts 3* (2022), Open5e `tob3` | The final book’s front matter confirms an OGL 1.0a designation with explicit exclusions. Use the final book’s notices for that edition. [Book’s license declaration](https://d1vzi28wh99zvq.cloudfront.net/pdf_previews/416964-sample.pdf) |
| 2 | Scenario provisioning | **Bell Warden** is recorded as a custom creature with DM-supplied stats and visual direction. **Beholder (2014)** used the 2014 *Monster Manual* entry as presented by AideDD for placement stats, with a Wizards article used to cross-check flying speed. The source list survives in the retained job manifest. [Provisioning contract](../../shared/scenario-provisioning.ts) · [AideDD Beholder](https://www.aidedd.org/dnd/monstres.php?vo=beholder) · [Wizards Beholder article](https://www.dndbeyond.com/posts/240-how-to-play-a-beholder-like-a-paranoid-mastermind) |

The **448 Kobold Press records** were labeled 2014 fifth edition in the source data. The catalog stores placement fields such as HP, AC, challenge rating, and speed. Identically named creatures can differ even at that level. Our seeded Giant Rat has AC 12 and no listed climb speed. The SRD 5.2.1 Giant Rat has AC 13 and a 30-foot climb speed. Edition matching matters independently of licensing. [Expansion build](../../scripts/build-creature-expansion.mjs) · [Seed data](../../shared/creature-library.ts) · [SRD 5.2.1, Giant Rat](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf#page=353)

## Combat actions and token art

The separate combat import prepared source records for 829 creatures. The backup shows **1,102 active source-backed profiles on 705 creatures**, plus five project-maintained profiles across three seed creatures. Of those 1,102, 418 include manual rider text distilled from the source action descriptions. The source mix matters for what the DM and players see on a card as well as for what comes out of a dice roll. [Combat action staging and provenance](../../catalog/combat-actions/README.md) · [Batch manifest](../../catalog/combat-actions/manifest.json) · [Action tables](../../db/schema.ts)

| Combat profile source | Active profiles | With manual rider text |
| --- | ---: | ---: |
| Wizards SRD 5.1 | 521 | 161 |
| Wizards SRD 5.2 family | 72 | 34 |
| Kobold Press *Creature Codex* | 168 | 73 |
| Kobold Press *Tome of Beasts 1, 2023 Edition* | 174 | 78 |
| Kobold Press *Tome of Beasts 2* | 167 | 72 |
| Kobold Press *Tome of Beasts 3* | 0 | 0 |

The three Kobold Press books with imported actions account for **509 profiles**, including **223 with rider text**. *Tome of Beasts 3* contributes placement metadata. Its staged records were marked as having no action supported by that import’s narrow attack contract. [Combat action manifest](../../catalog/combat-actions/manifest.json) · [Supported action contract](../../catalog/combat-actions/README.md)

Project docs and manifests record generated catalog art. The early token notes name adjacent campaign illustrations as visual references for some monsters and say the reference images were not copied into the token library. The manifests record bulk art direction and 1,000 WebP replacements. The two later scenario imports used separate provisioned art. Individual outputs and any rights in visual references were outside this audit. Generation is provenance for the image file. A distinctive creature depiction can still require independent review. [Token art provenance](../../public/assets/tokens/README.md) · [Catalog art preparation](../../scripts/prepare-creature-art.mjs) · [Bulk art conversion record](../../catalog/retirement-manifests/creature-original-png-v1-completion.json)

## What changes for the licensing decision

- **The beginner feature can stay CC BY 4.0.** Take its rules, creatures, and their actions from a small set checked against the official English SRD 5.2.1. Use the version-specific attribution in the app and with handouts and exports that carry adapted SRD material. Each token visual needs its own provenance. [SRD 5.2.1 legal page](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf#page=1) · [CC BY attribution conditions](https://creativecommons.org/licenses/by/4.0/legalcode#s3a)
- **The Kobold Press entries need their own review.** Open5e supplied data, and its repository license explicitly carves out third-party source content. If retaining or distributing material under the four books’ OGL grants, review each edition’s Open Game Content and Product Identity designations against the actual names, fields, and displayed actions. Clearly identify the Open Game Content, include the full OGL, and reproduce the applicable upstream Section 15 notices. The title-level grants are documented here. Exact notices and field-level clearance for all 448 rows and their actions remain unverified. U.S. copyright distinguishes game methods from expressive text and artwork, so the inventory count alone does not establish infringement or which individual fields need a license. [Open5e repository license](https://github.com/open5e/open5e-api/blob/staging/LICENSE.md) · [OGL §§ 6–10 and 15](https://koboldpress.com/open-game-license-version-1-0a/) · [U.S. Copyright Office guidance on games](https://www.copyright.gov/register/tx-games.html)
- **The Beholder is a concrete exception to resolve.** Wizards identifies it as Product Identity in the SRD 5.1 OGL release and explicitly lists it as omitted in its 5.2 FAQ. Neither SRD provides the imported 2014 stat block or a grant for our representation. Public access to the reference pages and separate generated token art establish how it was sourced. Keep the entry out of reusable packs and published handouts unless independent permission or another rights basis is established. [SRD 5.1 Product Identity declaration](https://media.dndbeyond.com/compendium-images/srd/5.1/SRD-OGL_V5.1.pdf#page=1) · [Wizards SRD FAQ](https://www.dndbeyond.com/srd)
- **Restore traceability before broadening use.** The manifests carry per-creature provenance. The catalog import drops those fields, and the database’s `source_asset` is an art path. Actions retain a short `source_ref`, and scenario import provenance survives in the job manifest. The checked-in catalog policy previously offered a general Wizards credit. The app terms give a general affiliation disclaimer, and this review found no corresponding catalog OGL or version-specific CC notice in the checked-in app. Preserve each entry’s edition, exact work and locator, applicable grant and notices, and art source separately. [Catalog importer](../../scripts/import-creature-batch.mjs) · [Worker routes](../../worker/index.ts) · [Catalog and action schema](../../db/schema.ts) · [Provisioning adapter](../../worker/adapters/d1-scenario-provisioning-repository.ts) · [App terms](../../app/terms/page.tsx) · [Earlier code review](../DEEP-CODE-REVIEW-2026-08-19.md)
