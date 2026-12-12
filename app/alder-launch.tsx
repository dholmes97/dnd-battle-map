"use client";
import { useState } from "react";
import { classes, paths, preset, portrait } from "@/shared/hero";
import { answerCheck, checkMath, type Check } from "@/shared/journal";
import type { HumanIdentity } from "@/shared/campaigns";
import type { CampaignPlayerInput } from "./campaign-list";
import { BookButton, Folio, Credit } from "./rulebook";

function Practice() {
  const [step, setStep] = useState(0);
  const [result, setResult] = useState<Check>();
  const h = preset("Fighter"),
    math = checkMath(h, "Athletics", 0);
  const roll = () => {
    const response = answerCheck(
      {
        id: "example",
        tokenId: "bram",
        name: h.name,
        reason: "Lift the sluice",
        mode: "normal",
        test: "Athletics",
        dice: [],
        manual: false,
        private: false,
        total: null,
        reveal: true,
        dc: 10,
        ...math,
      },
      [],
      () => Math.floor(Math.random() * 20) + 1,
    );
    if (response) setResult(response);
  };
  return (
    <div className="al-stack">
      <div className="al-banner">
        <small>Rehearsal · {step + 1} of 4</small>
        <h2>At the sluice</h2>
        <p>Try both sides of the table. Nothing is saved or sent.</p>
      </div>
      {step === 0 && (
        <>
          <small>DM · Read aloud</small>
          <blockquote>
            “A rusted lever is stuck halfway. Water is rising around your boots. What do you do?”
          </blockquote>
          <p>
            As Bram, tell the DM what you want to accomplish. You can try something that isn’t on your sheet.
          </p>
          <button className="al-gold" onClick={() => setStep(1)}>
            I’ll use my shoulder to lift the lever
          </button>
          <button onClick={() => setStep(2)}>I’ll look for another way across</button>
        </>
      )}
      {step === 1 && (
        <>
          <small>Player · Athletics</small>
          <h3>Beat or match 10</h3>
          <p>
            The DM asks for a Strength check with Athletics. Roll one twenty-sided die and add {math.modifier}{" "}
            for {math.explanation}.
          </p>
          {!result ? (
            <button className="al-gold" onClick={roll}>
              Roll d20
            </button>
          ) : (
            <article className="al-box" role="status">
              <h2>
                {result.dice[0]} + {result.modifier} = {result.total}
              </h2>
              <p>
                {Number(result.total) >= 10
                  ? "The lever rises. You hear water rush away."
                  : "The lever slips. You spot a loose pin beneath it, but the clatter wakes something nearby."}
              </p>
              <button onClick={() => setStep(2)}>Look downstream</button>
            </article>
          )}
        </>
      )}
      {step === 2 && (
        <>
          <div className="al-map-study">
            <span style={{ backgroundImage: `url(${portrait("Fighter")})` }} />
          </div>
          <details className="al-box">
            <summary>Preview a player handout</summary>
            <div className="al-banner">
              <h3>The last ferry</h3>
              <p>One boat is still out on the river. Can you get the bell to ring before dusk?</p>
            </div>
          </details>
          <small>DM · A choice</small>
          <p>
            A rat is guarding the far bridge. Give the group a chance to offer food, go around or stand their
            ground.
          </p>
          <button onClick={() => setStep(3)}>Leave bread and back away</button>
          <details className="al-box">
            <summary>If a fight breaks out</summary>
            <p>
              Roll initiative. On your turn drag your token, pick an attack and target. For a hit wait for
              reactions, then roll damage separately. The DM applies the final amount. On a miss you can still
              move. End your turn when ready.
            </p>
            <button onClick={() => setStep(3)}>End turn</button>
          </details>
        </>
      )}
      {step === 3 && (
        <>
          <small>DM · Close the scene</small>
          <h3>The way is clear.</h3>
          <p>
            Ask who goes first and what they’re watching for. During play, open the book in the map toolbar to
            request another roll or look up a rule.
          </p>
          <button
            onClick={() => {
              setStep(0);
              setResult(undefined);
            }}
          >
            Practice again
          </button>
        </>
      )}
      <Credit />
    </div>
  );
}

export function AlderLaunch({
  candidates,
  create,
  pending,
  error,
}: {
  candidates: HumanIdentity[];
  create?: (input: {
    name: string;
    starter: "roll" | "array";
    players: CampaignPlayerInput[];
  }) => Promise<boolean>;
  pending: boolean;
  error: string;
}) {
  const [mode, setMode] = useState<"practice" | "create">();
  const [method, setMethod] = useState<"roll" | "array">("roll");
  const [name, setName] = useState("Alder Crossing");
  const [members, setMembers] = useState<string[]>([]);
  return (
    <div className="alder">
      <div className="al-banner al-invite">
        <small>A first adventure &nbsp; ✦ &nbsp; 45–75 min</small>
        <h2>
          The Bell at
          <br />
          Alder Crossing
        </h2>
        <p>
          One last ferry. A silent bell.
          <br />
          Bring the boat home before dark.
        </p>
        <div className="al-wrap">
          {create && (
            <button
              className="al-gold"
              onClick={() => {
                setMembers(candidates.map((c) => c.id).slice(0, 3));
                setMode("create");
              }}
            >
              Start an adventure
            </button>
          )}
          <button onClick={() => setMode("practice")}>Try a practice scene</button>
          <BookButton />
        </div>
      </div>
      {mode && (
        <Folio
          title={mode === "practice" ? "Learn by playing" : "Gather the party"}
          busy={pending}
          close={() => setMode(undefined)}
        >
          {mode === "practice" ? (
            <Practice />
          ) : (
            <div className="al-stack">
              <div className="al-banner">
                <small>2024 rules · SRD 5.2.1</small>
                <h2>The Bell at Alder Crossing</h2>
                <p>Four scenes, a ready map and a way home without a fight. You’ll be the DM.</p>
              </div>
              <label>
                Campaign name
                <input value={name} maxLength={64} onChange={(e) => setName(e.target.value)} />
              </label>
              <h3>Choose two or three friends</h3>
              <p>
                Check friends in the order you want to assign heroes. Players can keep these heroes or build
                their own, including a Wizard.
              </p>
              {candidates.map((c) => {
                const index = members.indexOf(c.id),
                  career = classes[index];
                return (
                  <label className="al-member al-box" key={c.id}>
                    <input
                      type="checkbox"
                      checked={index >= 0}
                      onChange={(e) =>
                        setMembers(
                          e.target.checked ? [...members, c.id] : members.filter((id) => id !== c.id),
                        )
                      }
                    />
                    {career && (
                      <span className="al-face" style={{ backgroundImage: `url(${portrait(career)})` }} />
                    )}
                    <strong>{c.displayName}</strong>
                    {career && (
                      <span>
                        {paths[career].name} · {career}
                      </span>
                    )}
                  </label>
                );
              })}
              <label>
                Custom hero scores
                <select value={method} onChange={(e) => setMethod(e.target.value as "array" | "roll")}>
                  <option value="roll">Roll 4d6 and drop the lowest</option>
                  <option value="array">Standard array · 15, 14, 13, 12, 10, 8</option>
                </select>
              </label>
              <p>
                The starting party uses the standard array. For custom heroes the score method is fixed at
                creation. Each player gets one set of six scores.
              </p>
              {error && <p role="alert">{error}</p>}
              <button
                className="al-gold"
                disabled={pending || name.trim().length < 3 || members.length < 2 || members.length > 3}
                onClick={async () => {
                  if (
                    await create?.({
                      name: name.trim(),
                      starter: method,
                      players: members.map((identityId) => ({ identityId, character: null })),
                    })
                  )
                    setMode(undefined);
                }}
              >
                {pending ? "Preparing…" : "Create starter campaign"}
              </button>
              <Credit />
            </div>
          )}
        </Folio>
      )}
    </div>
  );
}
