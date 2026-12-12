"use client";
import { useState } from "react";
import { specimen } from "@/shared/field-guide";
import { checkMath, tests, type Check, type Journal } from "@/shared/journal";
import { signed } from "@/shared/hero";
import type { SharedToken } from "@/shared/contracts";
import type { RecordEvent } from "./session-planner";

function CheckRow({
  c,
  dm,
  control,
  record,
}: {
  c: Check;
  dm: boolean;
  control: boolean;
  record: RecordEvent;
}) {
  const [manual, setManual] = useState(false),
    [dice, setDice] = useState(["", ""]);
  const count = c.mode === "normal" ? 1 : 2;
  const values = dice.slice(0, count).map(Number);
  return (
    <article className="al-box al-stack">
      <small>
        {c.name} · {c.private ? "Private" : "Table"} · {c.mode}
      </small>
      <h3>
        {c.test} {signed(c.modifier)}
        {c.dc !== null ? ` · DC ${c.dc}` : ""}
      </h3>
      <p>{c.reason}</p>
      {c.explanation && <p>{c.explanation}</p>}
      {c.total !== null ? (
        <div role="status" className="al-result">
          <strong>
            {c.dice.join(" / ")} {signed(c.modifier)} = {c.total}
          </strong>{" "}
          {c.dc !== null && (c.total >= c.dc ? "Success" : "Setback")}
          {c.manual && " · physical dice"}
          {c.test === "Initiative" && (
            <p>Enter this result in the initiative roster. Group members share the value.</p>
          )}
        </div>
      ) : c.resolved ? (
        <p>Closed</p>
      ) : (
        <>
          {control ? (
            <>
              <div className="al-wrap">
                <button
                  className="al-gold"
                  onClick={() => void record({ type: "answer", id: c.id, manual: [] })}
                >
                  Roll {count === 2 ? "2" : ""}d20
                </button>
                <button aria-pressed={manual} onClick={() => setManual(!manual)}>
                  Use my dice
                </button>
              </div>
              {manual && (
                <div className="al-wrap">
                  {values.map((_, i) => (
                    <label key={i}>
                      Die {i + 1}
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={dice[i]}
                        onChange={(e) => setDice(dice.map((n, k) => (i === k ? e.target.value : n)))}
                      />
                    </label>
                  ))}
                  <button
                    disabled={values.some((n) => !Number.isInteger(n) || n < 1 || n > 20)}
                    onClick={() => void record({ type: "answer", id: c.id, manual: values })}
                  >
                    Record roll
                  </button>
                </div>
              )}
            </>
          ) : (
            <p>Waiting for {c.name}.</p>
          )}
          {dm && <button onClick={() => void record({ type: "close", id: c.id })}>Close request</button>}
        </>
      )}
    </article>
  );
}
export function TableChecks({
  j,
  actors,
  dm,
  record,
}: {
  j: Journal;
  actors: SharedToken[];
  dm: boolean;
  record: RecordEvent;
}) {
  const [chosen, setChosen] = useState(""),
    [test, setTest] = useState("Athletics"),
    [mode, setMode] = useState<Check["mode"]>("normal");
  const [dc, setDc] = useState("10"),
    [reason, setReason] = useState(""),
    [modifier, setModifier] = useState("0"),
    [reveal, setReveal] = useState(false),
    [secret, setSecret] = useState(false);
  const actor = actors.find((t) => t.id === chosen) ?? actors[0];
  const checks = [...j.checks].sort(
    (a, b) => Number(a.resolved || a.total !== null) - Number(b.resolved || b.total !== null),
  );
  const bonus = Number(modifier);
  return (
    <div className="al-stack">
      {dm && actor && (
        <details className="al-box" open={!checks.some((c) => c.total === null && !c.resolved)}>
          <summary>Request a check or save</summary>
          <div className="al-stack">
            <label>
              Who rolls?
              <select
                value={actor.id}
                onChange={(e) => {
                  setChosen(e.target.value);
                  setModifier("0");
                }}
              >
                {actors.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.hidden ? " · hidden" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Test
              <select value={test} onChange={(e) => setTest(e.target.value)}>
                {tests.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <div className="al-pair">
              <label>
                Difficulty · optional
                <input type="number" min={1} max={40} value={dc} onChange={(e) => setDc(e.target.value)} />
              </label>
              <label>
                {(actor.hero || specimen(actor.catalogCreatureId)) && test !== "Other"
                  ? "Extra modifier"
                  : "Total modifier"}
                <input
                  type="number"
                  value={modifier}
                  min={-30}
                  max={30}
                  onChange={(e) => setModifier(e.target.value)}
                />
              </label>
            </div>
            <p>
              {checkMath(actor.hero, test, bonus, actor.catalogCreatureId).explanation} ·{" "}
              {signed(checkMath(actor.hero, test, bonus, actor.catalogCreatureId).modifier)} total
            </p>
            {actor.hero?.career === "Fighter" &&
              actor.hero.level === 3 &&
              ["Athletics", "Initiative"].includes(test) && (
                <p>Champion grants advantage unless canceled by disadvantage.</p>
              )}
            {actor.hero?.career === "Fighter" && !actor.hero.choice && test === "Stealth" && (
              <p>Chain mail imposes disadvantage on Stealth.</p>
            )}
            <label>
              Dice
              <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="normal">Normal</option>
                <option value="advantage">Advantage · keep higher</option>
                <option value="disadvantage">Disadvantage · keep lower</option>
              </select>
            </label>
            <label>
              What’s at stake?
              <input
                maxLength={150}
                placeholder="Can you free the stuck lever?"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <label className="al-check">
              <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} /> DM and
              controller only
            </label>
            <label className="al-check">
              <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} /> Reveal
              DC and result
            </label>
            <button
              className="al-gold"
              disabled={
                !Number.isInteger(bonus) ||
                Math.abs(bonus) > 30 ||
                (!!dc && (!Number.isInteger(+dc) || +dc < 1 || +dc > 40))
              }
              onClick={async () => {
                if (
                  await record({
                    type: "request",
                    tokenId: actor.id,
                    test,
                    mode,
                    private: secret,
                    dc: dc ? +dc : null,
                    reveal,
                    reason,
                    modifier: bonus,
                  })
                )
                  setReason("");
              }}
            >
              Request roll
            </button>
          </div>
        </details>
      )}
      {!checks.length && (
        <p>
          The DM can request a check, a saving throw or initiative. Roll here or enter physical dice. Only the
          DM can see a hidden difficulty.
        </p>
      )}
      {checks.map((c) => (
        <CheckRow
          key={c.id}
          c={c}
          dm={dm}
          control={dm || !!actors.find((t) => t.id === c.tokenId)?.controlledByViewer}
          record={record}
        />
      ))}
    </div>
  );
}

export function Rulings({ record, j, dm }: { record: RecordEvent; j: Journal; dm: boolean }) {
  const [text, setText] = useState(""),
    [secret, setSecret] = useState(true);
  return (
    <div className="al-stack">
      <h3>Table rulings</h3>
      <p>
        Make a call for tonight. Mark questions to revisit here. The last 40 rulings are kept across this
        campaign.
      </p>
      {dm && (
        <>
          <label>
            Ruling or question
            <textarea rows={3} maxLength={260} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <label className="al-check">
            <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} /> Only the
            DM can see this
          </label>
          <button
            disabled={!text.trim()}
            onClick={async () => {
              if (await record({ type: "ruling", text, private: secret })) setText("");
            }}
          >
            {secret ? "Save privately" : "Share with the table"}
          </button>
        </>
      )}
      {j.rulings.map((r) => (
        <div className="al-box" key={r.id}>
          <small>{r.private ? "DM only" : "Shared"}</small>
          <p>{r.text}</p>
        </div>
      ))}
    </div>
  );
}
