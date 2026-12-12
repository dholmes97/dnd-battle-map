"use client";
import { useState } from "react";
import { newScene, type Plan, type Scene, type JournalEvent } from "@/shared/journal";
import type { EncounterState } from "@/shared/contracts";
import { specimen, budgetPerHero } from "@/shared/field-guide";
import { signed } from "@/shared/hero";
import { formatActionDamage } from "@/shared/combat-rolling";
import { Source, Credit } from "./rulebook";

export type RecordEvent = (e: JournalEvent) => Promise<boolean>;
const headings = {
  title: "Scene name",
  read: "Read aloud",
  prompt: "Choices, checks & stakes",
  clue: "Clue",
  win: "Success",
  miss: "Setback or another path",
};
export function SessionPlanner({
  plan,
  save,
  record,
  setup,
  onHandout,
  onCheck,
}: {
  plan: Plan;
  save: (p: Plan | undefined) => void;
  record: RecordEvent;
  setup: boolean;
  onHandout: () => void;
  onCheck: () => void;
}) {
  const [editing, setEditing] = useState(setup && !plan.premise);
  const scene = plan.scenes[plan.current];
  const change = (patch: Partial<Scene>) => ({
    ...plan,
    scenes: plan.scenes.map((s, i) => (i === plan.current ? { ...s, ...patch } : s)),
  });
  const submit = async (p: Plan) => {
    save(p);
    if (await record({ type: "plan", plan: p })) {
      save(undefined);
      setEditing(false);
    }
  };
  const field = (label: string, key: "premise" | "agreement" | "cast") => (
    <label>
      {label}
      <textarea
        value={plan[key]}
        maxLength={key === "agreement" ? 400 : 800}
        onChange={(e) => save({ ...plan, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <div className="al-stack">
      <div className="al-row">
        <small>
          DM only · Scene {plan.current + 1} / {plan.scenes.length}
        </small>
        <button onClick={() => setEditing(!editing)}>{editing ? "Preview" : "Edit plan"}</button>
      </div>
      {editing ? (
        <>
          {field("Table agreements", "agreement")}
          {field("Premise & goal", "premise")}
          {field("Cast & motives", "cast")}
        </>
      ) : (
        <>
          <p>{plan.premise || "Write an opening scene with Edit plan."}</p>
          <details className="al-box" open={plan.current === 0}>
            <summary>Before play · agreements & cast</summary>
            <p>{plan.agreement}</p>
            <p>{plan.cast}</p>
          </details>
        </>
      )}
      <div className="al-wrap">
        {plan.scenes.map((s, i) => (
          <button key={i} aria-pressed={i === plan.current} onClick={() => save({ ...plan, current: i })}>
            {i + 1} {s.title}
            {s.found ? " ✓" : ""}
          </button>
        ))}
      </div>
      {editing ? (
        <>
          {(Object.keys(headings) as Array<keyof typeof headings>).map((k) => (
            <label key={k}>
              {headings[k]}
              <textarea
                rows={k === "title" ? 1 : 3}
                value={scene[k]}
                maxLength={k === "title" ? 60 : 420}
                onChange={(e) => save(change({ [k]: e.target.value }))}
              />
            </label>
          ))}
          <div className="al-wrap">
            <button
              disabled={plan.scenes.length >= 8}
              onClick={() =>
                save({ ...plan, current: plan.scenes.length, scenes: [...plan.scenes, newScene()] })
              }
            >
              + Add scene
            </button>
            <button
              disabled={plan.scenes.length < 2}
              onClick={() =>
                save({
                  ...plan,
                  current: Math.max(0, plan.current - 1),
                  scenes: plan.scenes.filter((_, i) => i !== plan.current),
                })
              }
            >
              Remove from draft
            </button>
          </div>
        </>
      ) : (
        <>
          <small>Read aloud</small>
          <blockquote>{scene.read}</blockquote>
          <p>{scene.prompt}</p>
          <div className="al-wrap">
            <button onClick={onHandout}>Show handouts</button>
            {!setup && <button onClick={onCheck}>Call for a check</button>}
          </div>
          <label className="al-check">
            <input
              type="checkbox"
              checked={scene.found}
              onChange={(e) => save(change({ found: e.target.checked }))}
            />
            Clue found · {scene.clue}
          </label>
          <div className="al-box">
            <small>Success</small>
            <p>{scene.win}</p>
            <small>Setback</small>
            <p>{scene.miss}</p>
          </div>
        </>
      )}
      <div className="al-wrap">
        <button className="al-gold" onClick={() => void submit(plan)}>
          Save plan & position
        </button>
        {plan.current < plan.scenes.length - 1 && (
          <button onClick={() => void submit({ ...plan, current: plan.current + 1 })}>
            Save & advance →
          </button>
        )}
        <button onClick={() => save(undefined)}>Reload saved</button>
      </div>
    </div>
  );
}

export function Bestiary({ state }: { state: EncounterState }) {
  const [level, setLevel] = useState(1),
    [extra, setExtra] = useState(0);
  const heroes = state.tokens.filter((t) => t.kind === "character");
  const foes = state.tokens.filter((t) => t.kind === "monster" && !t.summonerTokenId);
  const creatures = foes.map((t) => specimen(t.catalogCreatureId));
  const total = creatures.reduce((n, c) => n + (c?.xp ?? 0), extra);
  const limits = [0, 1, 2].map((i) =>
    heroes.reduce((sum, t) => sum + budgetPerHero[(t.hero?.level ?? level) - 1][i], 0),
  );
  const [release, setRelease] = useState(state.table?.release ?? "5.1");
  return (
    <div className="al-stack">
      <small>Encounter estimate · 2024 rules only</small>
      <h3>
        {heroes.length} heroes · {foes.length} foes · {total} XP
      </h3>
      <p>{["Low", "Moderate", "High"].map((l, i) => l + " " + limits[i]).join(" · ")}</p>
      <meter min={0} max={Math.max(1, total, limits[2])} value={total} />
      <p>
        {total > limits[2]
          ? "Over the high budget. Consider fewer enemies or give the party an exit."
          : "Allow room for surprise, uneven terrain and depleted resources."}{" "}
        Includes hidden monsters. Check the party count if someone is away.
      </p>
      {creatures.some((c) => !c || c.release !== "5.2.1") && (
        <p>
          {creatures.filter((c) => !c).length} foes lack XP. Add those manually. Check any 2014 creatures for
          edition differences.
        </p>
      )}
      <div className="al-pair">
        {heroes.some((t) => !t.hero) && (
          <label>
            External hero level
            <input
              min={1}
              max={20}
              type="number"
              value={level}
              onChange={(e) => setLevel(Math.max(1, Math.min(20, Math.floor(+e.target.value))))}
            />
          </label>
        )}
        <label>
          Additional XP
          <input
            type="number"
            value={extra}
            min={0}
            onChange={(e) => setExtra(Math.max(0, Math.floor(+e.target.value)))}
          />
        </label>
      </div>
      <p>
        {Math.max(0, limits[0] - total)} XP left at low difficulty.{" "}
        {foes.length > 2 * heroes.length
          ? "Many attackers can overwhelm this group. Consider waves."
          : "Check whether a single hit could drop a hero."}
      </p>
      <Source page={202} />
      <label>
        Field guide
        <select value={release} onChange={(e) => setRelease(e.target.value as typeof release)}>
          <option value="5.2.1">2024 · SRD 5.2.1</option>
          <option value="5.1">2014 · SRD 5.1</option>
        </select>
      </label>
      {["rat", "wolf", "skeleton"].map((k) => {
        const b = specimen(`alder-${release === "5.1" ? 14 : 24}-${k}`)!;
        return (
          <article key={b.id} className="al-box">
            <div className="al-row">
              <span className="al-face" style={{ backgroundImage: `url(/alder/${k}-thumb-v1.webp)` }} />
              <h3>{b.name}</h3>
              <small>{b.xp} XP</small>
            </div>
            <p>
              AC {b.ac} · HP {b.hp} · {b.speed} ft · Initiative {signed(b.init)}
            </p>
            <p>
              STR / DEX / CON / INT / WIS / CHA
              <br />
              {b.stats.join(" / ")} · {b.senses}
            </p>
            {b.actions.map((a) => (
              <p key={a.name}>
                {a.name} {signed(a.attackBonus)} · {formatActionDamage(a)}
              </p>
            ))}
            <p>{b.special}</p>
            <p>At this table · {b.tactic}</p>
            <Source release={b.release} page={b.page} />
          </article>
        );
      })}
      <Credit release={release} />
    </div>
  );
}
