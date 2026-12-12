# Teaching a first session in D&D Battle Map

Research and product proposal · November 27, 2026

The [Alder Crossing play guide](../ALDER-CROSSING.md) describes the implementation, including the level 1–3 paths and the manual rulings that remain with the DM.

Use **2024 fifth-edition rules (5.5e), pinned to Wizards’ SRD 5.2.1**, for an optional beginner campaign. Lead with a guided level-1 builder for Fighter, Rogue, and Cleric. Players make a few meaningful choices, can roll ability scores if the table chooses that method, and get an explained first roll in play. Provide original ready-to-play characters as a quick option, a short original adventure, and in-app help for a first-time DM. The app can serve the reviewed rules and game content itself. The group needs the battle-map sign-in and a way to talk, which can be in person or over an existing call. There is no required D&D Beyond account, paid book, paid VTT, rules API, or hosted AI service. [Wizards SRD release and FAQ](https://www.dndbeyond.com/srd) · [Wizards edition labels](https://www.dndbeyond.com/posts/1804-start-playing-today-with-the-2024-d-d-free-rules)

| Research | What it covers |
| --- | --- |
| [Rules, content sources, and licensing](SOURCES-LICENSING.md) | Ruleset comparison, publication rights, approved source candidates, attribution and provenance, and current catalog findings |
| [D&D edition and licensing timeline](EDITION-LICENSING-TIMELINE.md) | Twenty years of edition releases, the 2023 licensing change, and the terms for third-party reuse |
| [SRD 5.1 and 5.2.1 comparison](SRD-5.1-VS-5.2.1.md) | What changes in character creation, play, and encounter preparation |
| [Creature library sources and licensing](CREATURE-LIBRARY-PROVENANCE.md) | Production snapshot inventory, combat and art provenance, and the extra obligations for legacy creatures |
| [Creative Commons creature alternatives](CC-CREATURE-ALTERNATIVES.md) | A proposed 2014 creature pack, source comparison, sample substitutions, and adoption steps |
| [Creature compatibility across editions](CREATURE-EDITION-COMPATIBILITY.md) | New stat block fields, what runs in either direction, and what needs DM review |
| [Character creation and campaign integration](CHARACTER-CREATION.md) | Play-now and guided-build flows, character sheet, verified build example, and tactical integration |
| [DM tooling and the first session](DM-TOOLING.md) | Preparation, rules lookup, live adjudication, an original starter adventure outline, and pilot scenarios |

## Why this fits the project

- Campaign Home already brings together Party, Encounters, and maintained combat actions. Add player-facing character creation and a portable sheet on Party cards, and add DM preparation to the existing Encounter Setup. Start combat on the battle map using the sheet’s roll-ready actions and the existing turn, HP, effect, and damage-adjudication flows. [Campaign home](../../app/campaign-home.tsx) · [Campaign API and encounter seeding](../../worker/campaigns.ts) · [Combat rolling requirements](../COMBAT-ROLLING-REQUIREMENTS.md)
- Use the existing prepared handout library and chat attachments for illustrated instructions, the opening reveal, turn references, and private clues. Give each instructional image a readable text equivalent and a suggested moment to send it from the scene card. Campaign Home supplies the initial character guidance before anyone enters an encounter. [Handout plan](DM-TOOLING.md#use-prepared-handouts-to-teach-and-reveal) · [Current handout interface](../../app/chat-handouts-ui.tsx)
- The current project documentation treats external sheets as authoritative. The proposed change introduces a native sheet as the authority for characters built in the beginner campaign and retains the external/manual workflow for existing characters. Approving this product scope would warrant updating those boundaries. Existing campaigns should retain their current behavior and rules assumptions, including Force of Nature. [Feature backlog](../FEATURE-BACKLOG.md) · [Combat rolling requirements](../COMBAT-ROLLING-REQUIREMENTS.md)
- The production sign-in currently serves four trusted people, so one can DM and up to three can play through their own identities. A group outside that invite list needs a separately approved change to membership and onboarding. Run the first product pilot within that boundary, with people unfamiliar with the new workflow. A later first-time-player pilot with outside invitees depends on that decision. [Project instructions](../../AGENTS.md) · [Trusted identities](../../shared/campaigns.ts) · [Authentication overview](../../README.md)
- Teach one decision at a time. An optional worked example can show how a DM calls for a check and how its total is calculated. The next scene can prompt the group to pick an action on their own. That is a design hypothesis based on worked-example research in other domains and should be tested with players. Wizards’ starter products also validate pregens and prepared scenes as an onboarding pattern. [Worked-example study](https://doi.org/10.1023/B:TRUC.0000021815.74806.F6) · [Wizards starter-set preparation walkthrough](https://www.dndbeyond.com/posts/2059-how-to-get-started-with-the-heroes-of-the)

## Proposed delivery order

| Stage | Playable outcome | Validate before moving on |
| --- | --- | --- |
| 1. Starter campaign rehearsal | A DM provisions one original level-1 session for two or three signed-in players. Players choose from three original characters, personalize them, and can read or print their sheet. The DM has scene notes, prepared handouts, a rules reference, verified starter stat blocks, and usable checks, saves, and combat actions. | The table plays from first sign-in to conclusion with all outside compendiums and rules APIs unavailable. Both a fight and a peaceful resolution are viable. The DM can share a visual lesson and a private clue using chat. |
| 2. Beginner release with guided creation | Players can build level-1 Fighter, Rogue, or Cleric characters with curated choices and review the results before activation. The table can use rolled ability scores or the standard array. DM rulings, resource handling, and sheet-to-encounter setup are usable without preparing manual action profiles. | One novice builds a valid martial character and one builds a valid caster, with no manual re-entry of HP, AC, or standard attack math. Refresh retains the same assignment choices and dice results. |
| 3. Continue the campaign | Add level 2–3 progression with SRD subclasses for supported classes, explicit rest/resource accounting, and more encounter-prep options. Wizard is a candidate fourth class. A separately versioned 2014 builder can follow if there is demand. | A level change carries forward valid choices and has an explicit effect on future encounter snapshots. Content notices travel with printed sheets and any portable data. |

Stage 1 is an independently useful pilot. Stages 1 and 2 together satisfy the proposed beginner release. A fully automated implementation of every game rule, broader paid-book content, and more rulesets have lower priority than getting one complete session to work.

## Pilot success criteria

- From the DM’s first completed sign-in, load a ready-to-run session in 15 minutes or less using starter defaults. A pregen player targets 3 minutes to ready, and a guided-build player targets 10 minutes. These are initial usability targets for observation, with time spent learning and time spent fixing mistakes recorded separately.
- Players can describe an intent, attempt a check when asked, complete a combat turn if one occurs, and explain why the app used their modifier. The DM can find the guidance for a common unfamiliar ruling in 20 seconds or less and proceed with a ruling when no supported action exists.
- At least one rehearsal exercises a missed attack, a hit followed by its separate damage roll, and a manual ruling. A second route exercises exploration and a resolution where the group does not have to defeat enemies. The DM can save and return to a session after a disconnect.
- Verify with at least two separate player views. Every player receives the currently intended public results. Hidden creatures, exact HP/AC, private rulings, and encounter spoilers follow the current projection boundaries. Repeat with third-party rules hosts blocked.
- Track what caused anyone to stop, ask the facilitator, or reach for an external resource. Use that record to prioritize the next rules cards and builder choices.

## Decisions and open questions

- **Proposed defaults** are English, level 1, two or three players, one DM, 45–75 minutes of play, the 2024 SRD, and one original adventure. Start the pilot with Fighter, Rogue, and Cleric and try the SRD’s rolled ability scores so players experience rolling as part of their character’s creation.
- **Identity** is the main scope decision. Testing with people beyond the four invited users requires a separate production access decision.
- **Resources across encounters** need an explicit product choice before full campaign continuity. The current fresh-encounter workflow starts characters at full HP. The proposal preserves that for a standalone session and uses a deliberate carry-forward workflow for linked scenes later.
- **Release rights** depend on the actual bundled assets and content. The research establishes source paths and conditions, and flags the current catalog records whose source license and version still need verification before reuse in a new library.
