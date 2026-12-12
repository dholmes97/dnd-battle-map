# DM tooling and the first session

[First-session research overview](README.md) · [Character creation](CHARACTER-CREATION.md) · [Rules and content licensing](SOURCES-LICENSING.md)

The DM needs a short answer to three recurring questions. What do I say next? Does this situation need a roll? What do I do with the result? Put preparation in Encounter Setup and provide live help from a compact map control. The DM can use an answer, make a different ruling, or ignore the prompt and continue.

## Prepare the session in Encounter Setup

| Feature | First-session behavior |
| --- | --- |
| One-page session planner | Start with a premise, player goal, cast, two or three possible scenes, clues, and possible outcomes. Put the opening sentence and first question at the top. Give each NPC one motive and one actionable cue. Keep the prep text editable and mark text intended for players. |
| Scene cards | Show the opening cue, what the players already know, two possible checks, success and miss outcomes, and a handout to send if relevant. Include a way to advance when the group skips a planned scene or takes another path. Track discovered clues privately. |
| Encounter budget | Take party size and level from prepared characters. Use SRD 5.2.1’s per-character threshold and the XP of each verified monster. Support same-level parties initially. Display XP used and remaining, monster count, and cautions such as many attackers, burst damage, or a difficult escape. Treat the result as planning guidance and let the DM adjust before launch. |
| Monster reference | Give the DM one compact, verified stat block per selected creature, including attack, save and effect details that require adjudication. Offer a simple suggested opening move, morale or retreat cue, and a way to use manual input for an unsupported action. |
| Table agreement | Include short prompts for tone, breaks, a way to pause or skip uncomfortable material, and how the group handles temporary rulings. Keep sensitive explanations out of shared logs. |
| Practice | Offer a disposable rehearsal with a player view, one example turn, and a sample handout. Reset rehearsal state without resetting a real encounter. |

The SRD provides encounter math, baseline rules, and procedures. Shea’s openly licensed resource document is a suitable source for prep checklists and flexible clues. Wizards’ first-DM guidance and starter product are experience references. [SRD 5.2.1, Playing the Game and Gameplay Toolbox](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf) · [Lazy GM’s Resource Document](https://slyflourish.com/lazy_gm_resource_document.html) · [Wizards’ first-DM guidance](https://www.dndbeyond.com/posts/159-starting-strong-at-your-first-dungeons-dragons)

### Example budget

At level 1, the SRD’s low-difficulty budget is 50 XP per character. That gives a party of three 150 XP. Two Giant Rats from this SRD cost 25 XP each, or 50 XP total. The unused budget is intentional for a first fight. Check the stat blocks and the scene, since surprise, starting position, available resources, and number of enemies affect play. Offer clear exits and a reason for creatures to leave. If the party shrinks to two, take out a rat for the suggested first-session version. [SRD 5.2.1, Combat Encounter Difficulty pp. 201–202 and Giant Rat p. 353](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf)

## Run play with short, searchable rules help

| At the table | Show or do | DM control |
| --- | --- | --- |
| A player tries something uncertain | Ask what they want to happen. Suggest a relevant ability and, where appropriate, a skill or tool. A DC guide supports an easy or moderate starting point. Explain the dice and modifier when the result returns. | Choose the check, DC, advantage/disadvantage, and likely consequences. For straightforward or impossible actions, continue without rolling. |
| A creature or hazard forces a save | Request the named save and show which effect triggered it. The roller sees how their authorized modifier was calculated. | Choose visibility, confirm the effect and DC, and apply the consequence manually when needed. |
| An attack is declared | Use the existing target, attack, verdict, and separate damage stage. Prompt for a reaction window on a hit and link to relevant guidance. | Use the existing separate privacy and approval flows for player and DM attacks. Keep cover judgments, conditional weapon masteries, damage adjustments, and unsupported effects under DM control. |
| A player asks what they can do | Offer a short turn checklist and explain movement, action, bonus action when a feature grants one, and reaction when triggered. Display only guidance relevant to the open question. | Decide whether a special interaction is possible. Explain grouped turn handling as project behavior where it differs from an individual initiative rule. |
| A status interrupts play | Link directly to the pertinent condition, concentration, dropping to zero HP, or rest rule. Put the first thing to do on top, with examples and source below. | Preserve the existing concentration acknowledgement. For unsupported statuses or recovery rules, give a manual place to track them and avoid silently changing HP or effects. |
| Nobody can settle a question quickly | Capture a short campaign ruling for later review. Present the source link and allow the DM to continue with a temporary answer. | Mark the ruling as private or share its plain-language result with the table. |

For common terms, provide a short explanation, when the rule applies, an example, and a link to its pinned source. Start with D20 tests, advantage/disadvantage, initiative and surprise, actions and reactions, cover, concentration, temporary HP, zero HP, common conditions, spell components, and rests. Include 2024-specific checks such as one spell slot spent on a turn. For instance, a natural 20 has special consequences for attacks and death saves. An ordinary ability check still compares its total with the DC. Use clear labels for an SRD rule, a table ruling, and battle-map behavior. [SRD 5.2.1, Playing the Game, Spells, and Rules Glossary](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf)

Add a structured check/save request alongside existing attack and damage features. Keep the actor, roll type, modifier, optional DC, who can see which details, and confirmation state explicit. Resolve once on the server and make the result recoverable on refresh. Use the current public/private conventions for existing combat and define a separate, clearly labeled visibility policy for new check/save requests. Private stat blocks, fog-hidden enemies, exact HP/AC, private difficulty targets, and unreleased results must stay server-filtered. Rules lookup should work independently of the live encounter poll. [Current roll projection](../../shared/combat-rolling.ts) · [Current table requirements](../../AGENTS.md) · [Architecture](../ARCHITECTURE.md)

### First worked roll

The DM describes a jammed sluice lever and asks how a player wants to free it. For the direct approach, the DM calls for a DC 10 Strength (Athletics) check. A roll of 6 for the example Fighter produces 11. The app explains that the +5 comes from +3 Strength and +2 proficiency in Athletics granted by Soldier. The DM explains what opening the lever changes. Show the target number only if the DM chose to reveal it. At the next obstacle, ask the player what they try and keep the explanation available on demand. Make manual dice resolution available so the DM can enter or narrate a physical roll. [Example Fighter](CHARACTER-CREATION.md#worked-calculation-for-the-fighter) · [SRD 5.2.1, D20 Tests](https://media.dndbeyond.com/compendium-images/srd/5.2/SRD_CC_v5.2.1.pdf)

## Use prepared handouts to teach and reveal

Handouts are part of the first-session flow. The DM prepares them in the existing encounter-scoped library, previews them in Encounter Setup, and attaches them to chat when the relevant scene begins. Scene notes can name the handout and suggest when to send it. Use Everyone for common instruction and visuals. For a private clue, send it to that player’s DM thread. Keep DM notes and spoiler versions in the private briefing or as unsent library items. Each entry below is a content proposal, with original art and wording or verified license provenance.

| Handout | Contents | Delivery |
| --- | --- | --- |
| Pick your hero | Three original role portraits with one line each for Fighter, Rogue, and Cleric, plus a sample action | Put an equivalent choice summary on Campaign Home so players have it before they enter an encounter. Send the visual through Everyone chat if choices are being discussed at the table. |
| How to roll | An original visual of a d20, a modifier, and a total. Explain when the DM asks for it. | Send with short chat text when you demonstrate the first check. Use **Show immediately** only when you want connected players to look up together. |
| Alder Crossing | A strong opening image or letter with the task and a visible landmark | Send to Everyone on arrival. Include the hook or a brief visual description in chat. |
| Your first turn | A readable one-screen reference for movement, an action, and checking for a relevant feature or reaction | Send to Everyone with the key text in chat before initiative, so it remains easy to reopen without interrupting a turn. |
| Waterworks sketch | An original sketch of the visible route, signs, and exits | Reveal through Everyone chat as the group discovers it. Keep the DM-only map markers and notes in Encounter Setup. |
| Private clue | One short clue with an original visual and an equivalent written description | Send only to the intended player. Let that player decide how to tell the group. |
| Session recap | The group’s outcome and a prompt for next time | Send to Everyone after play, with the takeaway readable directly in chat. |

The current viewer displays the image title as its alternative text. Include any essential instruction, clue, and visual description in the accompanying chat message or an equivalent accessible app surface. Keep embedded labels short and high-contrast, and preview at phone width in default Fit and explicit Actual size. The existing workflow accepts JPEG, PNG, or WebP inputs, stores a display copy up to 2,048 pixels on the longest edge plus a thumbnail, and uses server-authorized asset requests. Favor large labels and short captions over text-heavy pages. [Current handout UI](../../app/chat-handouts-ui.tsx) · [Current image bounds and visibility](../../shared/handout-domain.ts)

Use ordinary attachments by default so players control when to open them. Reserve **Show immediately** for the opening reveal or a moment the DM is actively teaching. It applies to new messages for connected recipients, queues simultaneous reveals, and leaves unread status alone. A reconnecting or offline recipient should find an ordinary unread attachment with its companion text. Keep the durable handout and its message together in the session record, and plan where to send a new copy if a future session uses a different encounter. [Handout behavior requirements](../../AGENTS.md) · [Current handout orchestration](../../app/use-chat-handouts.ts)

## Original starter scenario concept

**The Bell at Alder Crossing** · two or three level-1 characters · 45–75 minutes after character creation.

The river warning bell has fallen silent. The keeper asks the party to restore it before the evening ferry arrives. A flooded waterworks chamber and frightened animals give the group a problem they can talk through, investigate, or handle with a short fight.

| Beat | DM cue | What it teaches |
| --- | --- | --- |
| Meet the keeper | Ask each player how they know the ferry or why they want to help. The keeper can provide a clue if the conversation stalls. Present the original arrival handout. | Describe what your character says or does. Some good interactions need no dice. |
| Trace the fault | Show the visible waterworks sketch. Let players inspect the bell line, try the worked check on the lever, or look for a bypass. An unsuccessful check can cost time while still revealing how to reach the chamber. | Pick an approach, then see why the DM calls for a check and what the result changes. |
| Reach the chamber | Use a single cohesive, prepared battle map with obvious entrances and exits. Offer ways to distract or drive off the rats, and let a short fight happen if the group chooses that approach. Show the turn handout before initiative if needed. | Take turns, move with intent, make an attack if useful, and resolve damage as its own step. |
| Restore the bell | Let players describe the repair and what the keeper sees when the ferry arrives. A backup warning route keeps the session moving if the bell stays broken. Send the recap when the outcome is clear. | Choices have consequences. The session can end with a win, a partial success, or a new hook. |

This is an original scenario outline for testing. A pilot needs finished read-aloud cues, balanced creature and obstacle references, original or cleared artwork, and a prepared single full-scene map. Preload the map and handouts through Encounter Setup. The existing scenario preparation and chat flows can carry the scene assets and reveals. [Project map and handout requirements](../../AGENTS.md) · [Scenario preparation workflow](../DM-EMAIL-SCENARIO-PROVISIONING.md)

## Pilot checks

- Run once with the DM and at least two separate player sessions. Use an ordinary combat turn, a missed attack with no ordinary damage stage, a hit with separate damage, a save, and an improvised ruling. Try both character generation methods and keep the worked example available whichever method the table uses.
- Verify a player can follow the sequence using only the in-app content, including on a phone. Check text alternatives, Fit and Actual size, keyboard focus returning after the viewer closes, and readable chat text.
- Send a public and a private handout. Verify the other player cannot see or fetch the private attachment. Check that a live show cue opens only for intended connected recipients, offline participants can recover the original message, and the same reveal does not replay after refresh.
- Rehearse a peaceful outcome, a missing player, and an unexpected detour. Note the rules lookups and prep steps that slowed the session. Prioritize repeated sources of friction before adding more automation or options.
