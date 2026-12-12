# VTT cleanup results

Branch `codex/lean-vtt` starts at `339a537` on `codex/alder-crossing`. The starter story, game assets, dependencies and schema are unchanged. Switching back to that branch restores the original code without a database migration.

## Size

| Physical lines | Before | After | Change |
| --- | ---: | ---: | ---: |
| React and browser code | 12,080 | 11,909 | −171 |
| Styles | 2,968 | 2,859 | −109 |
| Shared rules and contracts | 5,688 | 5,648 | −40 |
| Worker and database adapters | 11,076 | 10,661 | −415 |
| Scripts | 2,450 | 2,358 | −92 |
| Build helpers, root config and schema | 1,070 | 1,075 | +5 |
| **All code excluding tests** | **35,332** | **34,510** | **−822** |
| Tests and fixtures | 15,423 | 14,984 | −439 |
| **Code including tests** | **50,755** | **49,494** | **−1,261 (2.48%)** |
| Nonblank code including tests | 47,843 | 46,658 | −1,185 |
| All tracked text including this report | 321,503 | 320,302 | −1,201 |

Count each tracked file ending in `.ts`, `.tsx`, `.mjs`, `.cjs`, `.js`, `.jsx` or `.css` once. Physical lines use Python `bytes.splitlines()` including blank lines. Tests include the Beyond20 harness. The broader text count includes every tracked file without a NUL byte, including documentation, migration SQL, generated snapshots, catalogs and lockfiles.

The code spans 295 files, up from 282 as shared helpers, adapters and fixtures gained their own modules. Source size fell from 2,506,923 to 2,455,095 bytes. Summing built JS, MJS and CSS files under `dist/client` gives 1,080,505 → 1,068,877 bytes. Under `dist/server` it gives 2,173,248 → 2,146,311 bytes. These are whole build totals before compression. They exclude art.

## Changes at the table

- An unchanged poll checks the participant, campaign and version without fetching the map or draft. A changed poll batches bounded collection reads and indexes effects, actions and controllers once.
- Starting combat assigns all initiative slots in one token update. Initiative edits and history replay use the same ordering rules. Encounter creation checks numbered name candidates in a single query.
- Map redraws reuse token coordinates and a stable resize observer. The live map stops scheduling animation while Encounter Setup is open. Drawing selection uses one nearest-distance pass.
- The campaign and map views share combat action decoding. Undo and redo share one history implementation. Common input, response, backup, provisioning and test database routines replace repeated implementations.
- Simultaneous moves can both commit when the only intervening version is a server-recorded move of a different token. Same-token conflicts, other intervening changes and older versions still fail atomically. Local preview serves the bundled creature thumbnails.

## Local Worker measurements

| Request | SQL before → after | Time before → after |
| --- | ---: | ---: |
| DM unchanged poll | 4 → 3 | 8.08 → 5.21 ms |
| Player unchanged poll | 4 → 3 | 7.45 → 4.40 ms |
| DM changed poll | 22 → 17 | 51.68 → 19.21 ms |
| Player changed poll | 21 → 16 | 40.14 → 16.27 ms |
| DM full state | 22 → 17 | 50.77 → 19.60 ms |
| Player full state | 21 → 16 | 43.05 → 15.72 ms |

The probe used the built Worker, Miniflare D1, all migrations and seeded Ember Keep with Kevin as DM and Dan as player. It counted D1 prepare calls including rate limits. Each request ran twice to warm up, then ten times through response body consumption. Times show the sixth sorted observation. Local timing varies with machine load and does not predict production latency or cost.

## Verification

| Suite | Before | After |
| --- | ---: | ---: |
| Node tests | 318 | 320 |
| Component tests | 214 | 215 |
| Browser tests across Chromium and WebKit | 40 | 42 |
| Node line / branch coverage | 85.02% / 78.75% | 87.74% / 79.77% |
| Component line / branch coverage | 49.07% / 38.26% | 52.15% / 39.40% |

- `npm run verify` passed with the existing coverage thresholds, including 21 browser scenarios per engine. The baseline component run needed a retry after a native worker crash. Strict unused-local and unused-parameter checks also passed on the final code.
- Playwright covered desktop and mobile layouts, keyboard navigation, draft handling, drawing history, spells, summons, campaign deletion and restoration, and a three-person starter session. A new two-window test checked that HP, undo, redo and chat reached the other window and that the DM could not undo the player's edit.
- All 10 live API scenarios passed. The last local run took 21 ms for two simultaneous moves to reach the observer and 26 ms for a ping to reach eight clients. Run `npm run test:browser:server` with port 4173 free, then `BATTLE_MAP_BASE_URL=http://localhost:4173 npm run test:live` in another shell. Use the disposable server because the tests change game state.
- A separate comparison against the original Worker matched all 40 response statuses and bodies across four identities, two campaigns, valid and invalid polling sessions, and active combat with private chat. Regression tests also cover private DM rolls and the final damage visible to a spectator.
- All eight Beyond20 refresh checks passed against the source inside the bundled r2 ZIP. Chrome callbacks were simulated. External sign-in, production D1/R2, real devices and a live D&D Beyond account were outside this local run.
