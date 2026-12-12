import { classes, portrait, preset, readBuild, sheet, stepHeroLevel, suggest, type Hero } from "../shared/hero.ts";
import { emptyJournal, type Plan } from "../shared/journal.ts";
import { defaultSharedFogPolygon } from "../shared/fog-of-war.ts";
import { MAX_CAMPAIGN_CHARACTERS_PER_CAMPAIGN } from "../shared/resource-limits.ts";
export const title = "The Bell at Alder Crossing";
export function riverPlan(): Plan {
  return {
    revision: 0,
    current: 0,
    premise:
      "Restore the ferry signal by dusk. An old floodgate jammed the bell line. The sound below is a frightened family of rats. Offer the party a lantern and a loaf of bread.",
    cast: "Ila · Keeper of the crossing. She blames herself for closing the sluice. Ask each hero what they left on the far bank.\nRen · Ferry pilot. Watch for her lantern when the river turns gold. She will answer three flashes.",
    agreement:
      "Agree on tone and breaks. Anyone can call a pause, skip a scene or fade to black. Settle uncertain rules for tonight and revisit them later.",
    scenes: [
      {
        title: "The keeper",
        read: "The river wears the color of a new copper coin. Above you a great bell swings in silence. A woman in wet boots offers you a lantern. “My daughter is on that ferry. Can you make the bell sing?”",
        prompt:
          "Ask why the heroes care. Give the key freely. If Ila hesitates, Insight DC 10 or Persuasion DC 10.",
        clue: "The three flashes of a lantern mean the channel is safe.",
        win: "Ila draws the bypass on a scrap of sailcloth.",
        miss: "She gives up the key, but stays to watch the water.",
        found: false,
      },
      {
        title: "A line under tension",
        read: "Under the tower, a thin braided line trembles against the wall. Spray rises through two timber bridges. Something scratches under the far wheel.",
        prompt:
          "Demonstrate a check. Athletics DC 10 lifts the stuck lever. Investigation DC 10 locates a release pin. Clever leverage needs no roll.",
        clue: "Bread crumbs lead from an open drain to the winch.",
        win: "The water slows. Give advantage on the next attempt to cross the slippery boards.",
        miss: "The lever rattles. A plank splits and shows the hidden release. Cross at the other bridge or make a DC 10 DEX save to keep the lantern dry.",
        found: false,
      },
      {
        title: "The nest",
        read: "Two bright eyes look up between the spokes. A nest of reeds has caught in the rope. Behind it, a smaller shape trembles.",
        prompt:
          "Reveal the rats from their cards. Animal Handling DC 10 with food or Survival DC 12 to move the nest. Leave a clear exit. Roll initiative only if threatened.",
        clue: "The grate opens onto a dry ledge above the river.",
        win: "They carry their young into the drain. The rope runs free.",
        miss: "They scatter to the bridges. If cornered they bite, then flee at the first safe opening. Offer a retreat.",
        found: false,
      },
      {
        title: "Last light",
        read: "A ferry lamp drifts toward the rocks. The tower rope lies slack at your feet. What will the people on the river hear?",
        prompt:
          "Invite a description of the repair. Tools or a good knot work. In a rush try Sleight of Hand DC 10 or Athletics DC 10. Let someone signal from the steps.",
        clue: "The bell has a second inscription underneath. It names a drowned village.",
        win: "The bell answers. Ren brings everyone home, and a second bell replies from below the water.",
        miss: "Three flashes or a shouted warning bring the ferry to the reed bank. What do you promise to fix tomorrow?",
        found: false,
      },
    ],
  };
}
export function starterStatements(
  db: D1Database,
  campaign: string,
  code: string,
  players: { membershipId: string }[],
  now: number,
) {
  const encounter = crypto.randomUUID();
  const setup = JSON.stringify({
    format: "dnd-map-setup",
    version: 1,
    walls: [],
    portals: [],
    labels: [],
    notes: [
      { id: "nest", x: 19, y: 8, text: "A reed nest blocks the winch. The frightened rats want to escape." },
      { id: "drain", x: 22, y: 2, text: "A safe ledge on the other side of the drain." },
    ],
    fog: {
      mode: "off",
      sharedPolygon: defaultSharedFogPolygon(24, 16),
      walls: [],
      doors: [],
      circles: [{ id: "winch", x: 18.5, y: 7.5, radius: 1.35 }],
    },
  });
  const plan = riverPlan();
  const statements = [
    db
      .prepare(
        `INSERT INTO encounters
    (id,campaign_id,code,name,version,status,map_asset,active_map_image_id,active_map_setup_json,draft_map_image_id,draft_map_setup_json,draft_updated_at,
    grid_width,grid_height,current_round,strict_movement,updated_at,dm_briefing,journal_json)
    VALUES (?,?,?,?,1,'setup','','alder-waterworks-v1',?,'alder-waterworks-v1',?,?,24,16,0,1,?,?,?)`,
      )
      .bind(
        encounter,
        campaign,
        code,
        title,
        setup,
        setup,
        now,
        now,
        plan.premise,
        JSON.stringify({ ...emptyJournal(), plan }),
      ),
  ];
  players.forEach(({ membershipId }, i) => {
    const h = preset(classes[i]),
      s = sheet(h),
      id = crypto.randomUUID();
    statements.push(
      db
        .prepare(
          `INSERT INTO campaign_characters
        (id,campaign_id,controller_membership_id,name,class_name,art_asset,size,speed,armor_class,max_hp,sort_order,is_active,created_at,updated_at,hero_json)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)`,
        )
        .bind(
          id,
          campaign,
          membershipId,
          h.name,
          h.career,
          portrait(h.career),
          s.size,
          s.speed,
          s.ac,
          s.maxHp,
          i * 10,
          now,
          now,
          JSON.stringify(h),
        ),
      db
        .prepare(
          `INSERT INTO tokens
        (id,encounter_id,name,x,y,art_asset,kind,size,speed,armor_class,hp,max_hp,campaign_character_id,updated_at)
        VALUES (?,?,?,3.5,?,?,'character',?,?,?,?,?,?,?)`,
        )
        .bind(
          crypto.randomUUID(),
          encounter,
          h.name,
          6.5 + i * 1.5,
          portrait(h.career),
          s.size,
          s.speed,
          s.ac,
          s.maxHp,
          s.maxHp,
          id,
          now,
        ),
    );
  });
  for (let i = 0; i < (players.length === 3 ? 2 : 1); i++) {
    statements.push(
      db
        .prepare(
          `INSERT INTO tokens
      (id,encounter_id,name,x,y,art_asset,kind,size,speed,climb_speed,armor_class,hp,max_hp,catalog_creature_id,is_hidden,updated_at)
      VALUES (?,?,?,16.5,?,'/alder/rat-v1.webp?v=24','monster','small',30,30,13,7,7,'alder-24-rat',1,?)`,
        )
        .bind(crypto.randomUUID(), encounter, "Giant Rat " + (i + 1), 6.5 + i * 2, now),
    );
  }
  return statements;
}

export async function saveHero(
  db: D1Database,
  campaign: string,
  identity: string,
  body: Record<string, unknown>,
  die: () => number,
) {
  const levelChange = body.intent === "advance" || body.intent === "lower" ? body.intent : null;
  const record = await db
    .prepare(
      `SELECT cm.id, cm.hero_revision,cm.hero_draft,c.score_method,cc.id AS character_id,cc.hero_json
    FROM campaign_memberships cm JOIN campaigns c ON cm.campaign_id=c.id
    LEFT JOIN campaign_characters cc ON cc.controller_membership_id=cm.id AND cc.hero_json IS NOT NULL AND cc.is_active=1
    WHERE cm.campaign_id=? AND cm.role='player' AND c.rules_release='5.2.1' AND c.score_method IS NOT NULL
    AND ((?=0 AND cm.identity_id=?) OR (?=1 AND cc.id=? AND EXISTS
      (SELECT 1 FROM campaign_memberships dm WHERE dm.identity_id=? AND dm.campaign_id=c.id AND dm.role='dm'))) LIMIT 1`,
    )
    .bind(
      campaign,
      levelChange ? 1 : 0,
      identity,
      levelChange ? 1 : 0,
      typeof body.characterId === "string" ? body.characterId : "",
      identity,
    )
    .first<{
      id: string;
      hero_revision: number;
      hero_draft: string | null;
      score_method: string;
      character_id: string | null;
      hero_json: string | null;
    }>();
  if (!record) return "Only the player can build this hero. Only the campaign DM can change levels.";
  if (
    !record.character_id &&
    (await db
      .prepare("SELECT 1 FROM campaign_characters WHERE controller_membership_id=? AND is_active=1")
      .bind(record.id)
      .first())
  )
    return "This membership uses an external character.";
  const current: Hero = record.hero_json ? JSON.parse(record.hero_json) : preset("Fighter");
  if (levelChange ? current.revision !== body.revision : record.hero_revision !== body.revision)
    return "This hero changed. Reopen the campaign to load the current sheet.";
  const draft: Hero = record.hero_draft ? JSON.parse(record.hero_draft) : current;
  const quick = body.intent === "quick";
  const pregen =
    quick && typeof body.career === "string" ? classes.find((c) => c === body.career) : undefined;
  if (quick && (!pregen || (current.rolls.length && pregen !== current.career)))
    return "Keep the current class or use the builder for rolled heroes.";
  const ready = pregen && !current.rolls.length ? { ...preset(pregen), level: current.level } : current;
  const h = levelChange
    ? stepHeroLevel(current, levelChange)
    : quick
      ? readBuild({ ...ready, name: body.name, pronouns: body.pronouns, motive: body.motive }, ready)
      : readBuild(body.hero, draft);
  if (levelChange && !h) return "Starter heroes must stay between levels 1 and 3.";
  if (
    !h ||
    typeof body.intent !== "string" ||
    (!levelChange && !["quick", "roll", "finish", "draft", "activate"].includes(body.intent))
  )
    return "Review the character choices.";
  const activate = quick || !!levelChange || body.intent === "activate";
  if (body.intent === "roll" || body.intent === "finish") {
    if (record.score_method !== "roll" || h.rolls.length >= 6) return "These ability scores are already set.";
    const limit = body.intent === "roll" ? h.rolls.length + 1 : 6;
    while (h.rolls.length < limit) h.rolls.push([die(), die(), die(), die()]);
    h.order = suggest(h.career, h.choice, h.rolls);
  }
  const now = Date.now(),
    stamp = crypto.randomUUID();
  const statements = [
    db
      .prepare(
        `INSERT INTO mutation_assertions(operation_id,valid,created_at)
      SELECT ?,EXISTS(SELECT 1 FROM campaign_memberships WHERE id=? AND hero_revision=?),?`,
      )
      .bind(stamp, record.id, record.hero_revision, now),
    db
      .prepare("UPDATE campaign_memberships SET hero_draft=?,hero_revision=hero_revision+1 WHERE id=?")
      .bind(
        (levelChange || quick) && record.hero_draft
          ? JSON.stringify({ ...draft, level: h.level })
          : activate
            ? null
            : JSON.stringify(h),
        record.id,
      ),
  ];
  if (activate) {
    if (!quick && !levelChange && record.score_method === "roll" && h.rolls.length !== 6)
      return "Roll all six scores before activation.";
    if (h.name.length < 2) return "Enter a name of at least two characters.";
    if (
      await db
        .prepare("SELECT 1 FROM campaign_characters WHERE campaign_id=? AND lower(name)=lower(?) AND id<>?")
        .bind(campaign, h.name, record.character_id ?? "")
        .first()
    )
      return "Another hero has this name. Give yours a distinctive name.";
    const s = sheet(h);
    h.revision = current.revision + 1;
    const values = [
      h.name,
      h.career,
      portrait(h.career),
      s.size,
      s.speed,
      s.ac,
      s.maxHp,
      JSON.stringify(h),
      now,
    ];
    if (record.character_id) {
      statements.push(
        db
          .prepare(
            `UPDATE campaign_characters SET name=?,class_name=?,art_asset=?,size=?,speed=?,armor_class=?,max_hp=?,hero_json=?,updated_at=?
        WHERE id=? AND controller_membership_id=?`,
          )
          .bind(...values, record.character_id, record.id),
      );
    } else {
      const count = await db
        .prepare("SELECT COUNT(*) AS n FROM campaign_characters WHERE campaign_id=?")
        .bind(campaign)
        .first<{ n: number }>();
      if (!count || count.n >= MAX_CAMPAIGN_CHARACTERS_PER_CAMPAIGN) return "The party is full.";
      statements.push(
        db
          .prepare(
            `INSERT INTO campaign_characters(name,class_name,art_asset,size,speed,armor_class,max_hp,hero_json,updated_at,id,campaign_id,controller_membership_id,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .bind(...values, crypto.randomUUID(), campaign, record.id, now),
      );
    }
  }
  if (activate) {
    // Wake open setup screens to show the explicit import option. The tokens stay frozen.
    statements.push(
      db
        .prepare("UPDATE encounters SET version=version+1 WHERE campaign_id=? AND status='setup'")
        .bind(campaign),
    );
  }
  statements.push(db.prepare("DELETE FROM mutation_assertions WHERE operation_id=?").bind(stamp));
  try {
    await db.batch(statements);
  } catch (error) {
    if (String(error).includes("mutation_conflict"))
      return "Another window saved first. Reopen the campaign.";
    throw error;
  }
  return null;
}
