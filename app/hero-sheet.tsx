"use client";
import Image from "next/image";
import { paths, origins, sheet, signed, portrait, type Hero } from "@/shared/hero";
import { formatActionDamage } from "@/shared/combat-rolling";
import { spellGuide } from "@/shared/spell-guide";
import { spellPages } from "@/shared/credits";
import { Source, Credit } from "./rulebook";

export function HeroSheet({ hero: h }: { hero: Hero }) {
  const s = sheet(h),
    info = paths[h.career],
    origin = origins[h.origin];
  const spells = [
    ["Cantrips", s.cantrips],
    ["Prepared", s.prepared],
    ["Magic Initiate", s.innate],
    ["Spellbook", s.book],
  ] as const;
  const con = s.stats[2].mod;
  return (
    <article className="al-sheet al-stack">
      <header className="al-row">
        <Image unoptimized width={100} height={100} alt="" src={portrait(h.career)} />
        <div>
          <small>
            {info.species} · {h.origin} · Level {h.level} {h.career} {h.level === 3 && info.subclass}
          </small>
          <h2>{h.name || "Unnamed hero"}</h2>
          <p>
            {h.pronouns && h.pronouns + " · "}
            {h.motive}
          </p>
        </div>
      </header>
      <div className="al-stats">
        {[
          ["HP", s.maxHp],
          ["AC", s.ac],
          ["Speed", s.speed + " ft"],
          ["Initiative", signed(s.initiative)],
          ["Passive", s.passive],
          ["Training", "+2"],
        ].map(([name, n]) => (
          <span key={name}>
            <small>{name}</small>
            <b>{n}</b>
          </span>
        ))}
      </div>
      <p>{info.cue}</p>
      <details className="al-box">
        <summary>My first turn</summary>
        <p>
          Move up to your speed, before or after your action. Pick a target and attack, help a friend, or try
          something else. A feature may grant a bonus action. Save your reaction for its trigger. At this
          table, summons share your turn. Finish the whole group before ending it.
        </p>
        <p>
          {s.held} {s.training} Each listed kit uses trained armor only. Heavy armor can slow you. A shield
          occupies one hand.
        </p>
        <p>{s.math}</p>
      </details>
      <section className="al-box">
        <h3>Ability scores & saves</h3>
        <div className="al-stats">
          {s.stats.map((a) => (
            <span key={a.key}>
              <small>
                {a.key} {a.score}
              </small>
              <b>{signed(a.mod)}</b>
              {a.base} + {a.boost}
              <strong>
                Save {signed(a.save)}
                {a.trained ? " ✦" : ""}
              </strong>
            </span>
          ))}
        </div>
        <p>
          Base + background gives your score. Subtract 10 and halve, rounding down, for the modifier. Trained
          saves ✦ include +2.
        </p>
        <p>
          HP {s.maxHp} · {info.die} {signed(con)} CON
          {h.level > 1 && ` + ${h.level - 1} × ${Math.max(1, info.die / 2 + 1 + con)}`}
          {info.species === "Dwarf" && ` + ${h.level} Toughness`}. AC {s.ac} · {s.armor}.{" "}
          {s.speed === 20 && "Chain mail slows you without STR 13."} Passive Perception is 10 plus Perception.
          Initiative uses DEX{h.origin === "Criminal" && " + 2 Alert"}.
        </p>
      </section>
      <section className="al-box">
        <h3>Ready to roll</h3>
        <p>
          Roll d20 + the attack bonus against AC. Wait for reactions before rolling damage. Handle conditional
          effects with your DM.
        </p>
        {s.actions.map((a) => (
          <div className="al-rule" key={a.name}>
            <strong>
              {a.name} {signed(a.attackBonus)} · {a.rangeFeet ?? a.reachFeet} ft
            </strong>{" "}
            · {formatActionDamage(a)}
            <p>{a.manualRiderText}</p>
          </div>
        ))}
      </section>
      {s.casting !== null && (
        <section className="al-box">
          <h3>
            Spellcasting · {h.career === "Cleric" ? "WIS" : "INT"} {signed(s.casting)}
          </h3>
          <p>
            Spell attack {signed(2 + s.casting)} · Spell save DC {10 + s.casting} (8 + proficiency +
            modifier). Check components and spend slots on the map sheet.
          </p>
          <p>
            Only one spell slot per turn. V requires speech, S a free hand, M a material component or an
            eligible focus. Use one hand for both S and M. Check costs and exceptions on the linked page.
          </p>
          {spells.map(([label, list]) =>
            list.length ? (
              <div key={label} className="al-rule">
                <small>{label}</small>
                {list.map((name) => {
                  const [level, time, range, components, duration, guide] = spellGuide[name];
                  return (
                    <details key={name}>
                      <summary>
                        {name} · {level ? "Lv " + level : "Free"}
                        {duration.startsWith("Concentration") ? " ◇" : ""}
                      </summary>
                      <p>
                        {time} · {range} · {components} · {duration}
                      </p>
                      <p>{guide}</p>
                      <Source page={spellPages[name]} />
                    </details>
                  );
                })}
              </div>
            ) : null,
          )}
          <p>
            ◇ Concentration · Resolve saves, healing and split targets with your DM. Rituals take ten extra
            minutes and cost no slot.
          </p>
        </section>
      )}
      <section className="al-box">
        <h3>Skills</h3>
        <div className="al-skills">
          {s.tests.map((t) => (
            <div key={t.name}>
              <strong>
                {t.name} {signed(t.total)}
              </strong>
              <p>
                {t.key} {signed(t.mod)}{" "}
                {t.bonus ? `+${t.bonus} ${t.bonus === 4 ? "Expertise" : t.grant}` : ""}{" "}
                {t.extra ? `+${t.extra} Thaumaturge` : ""}
              </p>
            </div>
          ))}
        </div>
      </section>
      <section className="al-box">
        <h3>{origin.feat} & features</h3>
        {s.features.map((f) => (
          <p key={f}>{f}</p>
        ))}
        <p>{s.resources.map((r) => r.name + " × " + r.max).join(" · ")}</p>
        <Source page={info.page} />
      </section>
      <section className="al-box">
        <h3>In your pack</h3>
        <p>
          {s.kit}. {origin.gear}.
        </p>
        <p>
          {s.size} · {origin.tool} · {s.languages.join(", ")}.
        </p>
        <p>
          {h.rolls.length === 6
            ? `4d6 drop lowest · ${h.rolls.map((r) => r.join(" ")).join(" / ")}`
            : "Standard array"}{" "}
          · Sheet v{h.revision}.
        </p>
      </section>
      <Credit />
    </article>
  );
}
