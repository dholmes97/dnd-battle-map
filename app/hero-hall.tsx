"use client";
import { useRef, useState } from "react";
import type { CampaignAccessResponse, CampaignAccessSummary } from "@/shared/campaigns";
import {
  bestThree,
  classes,
  languages,
  origins,
  paths,
  portrait,
  preset,
  scorePool,
  sheet,
  stepHeroLevel,
  suggest,
  type LevelChange,
  type Hero,
  type Origin,
  type Ability,
} from "@/shared/hero";
import { battleMapApi } from "./battle-map-api";
import { Folio, BookButton } from "./rulebook";
import { HeroSheet } from "./hero-sheet";

function Scores({
  hero: h,
  update,
  rolling,
}: {
  hero: Hero;
  update: (patch: Partial<Hero>) => void;
  rolling: boolean;
}) {
  const pool = scorePool(h.rolls),
    s = sheet(h),
    options = origins[h.origin].options;
  const boosts: Ability[][] = [
    ...options.flatMap((a) => options.filter((b) => b !== a).map((b) => [a, b])),
    [...options],
  ];
  return (
    <div className="al-stack">
      <h3>{rolling ? "Your six rolls" : "Your standard array"}</h3>
      <p>
        {rolling
          ? "Roll four dice for each score. The lowest die drops out. Results save immediately and stay with you even if you change paths."
          : "Use all six numbers once. Swapping two scores changes the stats below."}
      </p>
      {rolling && (
        <div className="al-dice" aria-live="polite">
          {h.rolls.map((r, i) => (
            <div key={i}>
              {r.map((n, k) =>
                r.indexOf(Math.min(...r)) === k ? <del key={k}>{n}</del> : <b key={k}>{n}</b>,
              )}
              <strong>{bestThree(r)}</strong>
            </div>
          ))}
        </div>
      )}
      {(!rolling || h.rolls.length === 6) && (
        <>
          <div className="al-row">
            <h3>Assign scores</h3>
            <button onClick={() => update({ order: suggest(h.career, h.choice, h.rolls) })}>
              Suggest for {h.career}
            </button>
          </div>
          <div className="al-assign">
            {s.stats.map((a, i) => (
              <label key={a.key}>
                {a.key}
                <select
                  aria-label={a.key + " base score"}
                  value={h.order[i]}
                  onChange={(e) => {
                    const order = [...h.order],
                      to = order.indexOf(Number(e.target.value));
                    [order[to], order[i]] = [order[i], order[to]];
                    update({ order });
                  }}
                >
                  {pool.map((n, k) => (
                    <option key={k} value={k}>
                      {n} · #{k + 1}
                    </option>
                  ))}
                </select>
                <span>
                  + {a.boost} = {a.score}
                </span>
              </label>
            ))}
          </div>
          <label>
            {h.origin} bonuses
            <select
              value={h.boosts.join()}
              onChange={(e) => update({ boosts: e.target.value.split(",") as Ability[] })}
            >
              {boosts.map((b) => (
                <option key={b.join()} value={b.join()}>
                  {b.map((a, i) => a + " +" + (b.length === 2 && !i ? 2 : 1)).join(" · ")}
                </option>
              ))}
            </select>
          </label>
          <p>
            {s.maxHp} HP · AC {s.ac} · {s.speed} ft · {s.actions[0].name}{" "}
            {s.actions[0].attackBonus >= 0 ? "+" : ""}
            {s.actions[0].attackBonus} to hit
          </p>
        </>
      )}
    </div>
  );
}

function Builder({
  campaign,
  close,
  submit,
  busy,
  message,
}: {
  campaign: CampaignAccessSummary;
  close: () => void;
  submit: (body: object) => Promise<CampaignAccessSummary | undefined>;
  busy: boolean;
  message: string;
}) {
  const current = campaign.characters.find((c) => c.hero)?.hero;
  const [h, setHero] = useState(campaign.heroDraft ?? current ?? preset("Fighter"));
  const [step, setStep] = useState(0);
  const start = useRef<HTMLDivElement>(null);
  const navigate = (i: number) => {
    setStep(i);
    start.current?.closest(".al-scroll")?.scrollTo?.(0, 0);
  };
  const update = (patch: Partial<Hero>) => setHero({ ...h, ...patch });
  const info = paths[h.career],
    rolling = campaign.scoreMethod === "roll",
    remaining = rolling && h.rolls.length < 6;
  const save = async (intent: string, next = step) => {
    const saved = await submit({ intent, hero: h, revision: campaign.heroRevision });
    if (!saved) return;
    if (intent === "activate") {
      close();
      return;
    }
    if (saved.heroDraft) setHero(saved.heroDraft);
    if (step !== next) navigate(next);
  };
  return (
    <div className="al-stack">
      <div ref={start} className="al-wrap al-steps">
        {["Path", "Story", "Abilities", "Review"].map((title, i) => (
          <button
            key={title}
            aria-pressed={step === i}
            disabled={busy || (i === 3 && remaining)}
            onClick={() => navigate(i)}
          >
            {i + 1} · {title}
          </button>
        ))}
      </div>
      <fieldset className="al-stack" disabled={busy}>
        {step === 0 && (
          <>
            <p>
              Pick a ready-made hero to customize. Changing paths resets story choices and keeps any rolls.
              Each path comes with a species and a curated set of skills and equipment.
            </p>
            <div className="al-paths">
              {classes.map((c) => (
                <button
                  key={c}
                  aria-pressed={c === h.career}
                  style={{
                    backgroundImage: `linear-gradient(transparent 34%,#071419ed 88%),url(${portrait(c)})`,
                  }}
                  onClick={() => {
                    if (c !== h.career)
                      setHero({ ...preset(c, h.rolls), level: h.level, revision: h.revision });
                  }}
                >
                  <b>{c}</b>
                  {paths[c].species} · {paths[c].role}
                </button>
              ))}
            </div>
            <p>{info.cue}</p>
            <label>
              Training
              <select
                value={h.choice}
                onChange={(e) => {
                  const choice = Number(e.target.value) as 0 | 1;
                  update({
                    choice,
                    order: suggest(h.career, choice, h.rolls),
                    ...(h.career === "Fighter"
                      ? { boosts: [choice ? "DEX" : "STR", "CON"] as Ability[], origin: "Soldier" }
                      : {}),
                  });
                }}
              >
                {info.choices.map((c, i) => (
                  <option key={c} value={i}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <p>
              {sheet(h).kit} · At level 3 you become a {info.subclass}.
            </p>
          </>
        )}
        {step === 1 && (
          <>
            <div className="al-pair">
              <label>
                Hero name
                <input maxLength={40} value={h.name} onChange={(e) => update({ name: e.target.value })} />
              </label>
              <label>
                Pronouns · optional
                <input
                  maxLength={28}
                  value={h.pronouns}
                  onChange={(e) => update({ pronouns: e.target.value })}
                />
              </label>
            </div>
            <label>
              Why does this crossing matter to you?
              <input maxLength={180} value={h.motive} onChange={(e) => update({ motive: e.target.value })} />
            </label>
            <label>
              Background
              <select
                value={h.origin}
                onChange={(e) => {
                  const origin = e.target.value as Origin;
                  update({ origin, boosts: origins[origin].options.slice(0, 2) });
                }}
              >
                {info.origins.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
            <p>
              {origins[h.origin].feat} · {origins[h.origin].skills.join(" and ")} · {origins[h.origin].tool}
            </p>
            <p>Along with Common, choose two languages.</p>
            <div className="al-pair">
              {h.languages.map((lang, i) => (
                <label key={i}>
                  Language {i + 1}
                  <select
                    value={lang}
                    onChange={(e) =>
                      update({ languages: h.languages.map((l, k) => (k === i ? e.target.value : l)) })
                    }
                  >
                    {languages
                      .filter((l) => l !== h.languages[1 - i])
                      .map((l) => (
                        <option key={l}>{l}</option>
                      ))}
                  </select>
                </label>
              ))}
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <Scores hero={h} rolling={rolling} update={update} />
            {remaining && (
              <div className="al-wrap">
                <button className="al-gold" onClick={() => void save("roll")}>
                  Roll score {h.rolls.length + 1}
                </button>
                <button onClick={() => void save("finish")}>Roll remaining scores</button>
              </div>
            )}
          </>
        )}
        {step === 3 && (
          <>
            <HeroSheet hero={h} />
            <p>
              This replaces {current?.name ?? "your character"} on the campaign roster. The DM can import the
              new sheet into an existing encounter during setup.
            </p>
          </>
        )}
      </fieldset>
      <div className="al-footer">
        <p role="status">{busy ? "Saving…" : message}</p>
        <div className="al-wrap">
          {step > 0 && (
            <button disabled={busy} onClick={() => navigate(step - 1)}>
              Back
            </button>
          )}
          <button disabled={busy} onClick={() => void save("draft")}>
            Save private draft
          </button>
          {step === 3 ? (
            <button
              className="al-gold"
              disabled={busy || h.name.trim().length < 2}
              onClick={() => void save("activate")}
            >
              Activate {h.name}
            </button>
          ) : (
            <button
              className="al-gold"
              disabled={busy || (step === 2 && remaining)}
              onClick={() => void save("draft", step + 1)}
            >
              Save & continue
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function QuickHero({
  current,
  busy,
  submit,
  close,
}: {
  current: Hero;
  busy: boolean;
  submit: (body: object) => Promise<CampaignAccessSummary | undefined>;
  close: () => void;
}) {
  const [h, set] = useState(() =>
    current.rolls.length
      ? current
      : {
          ...preset(current.career),
          name: current.name,
          pronouns: current.pronouns,
          motive: current.motive,
          level: current.level,
        },
  );
  const fixed = current.rolls.length > 0;
  return (
    <div className="al-stack">
      {!fixed && (
        <div className="al-paths">
          {classes.slice(0, 3).map((c) => (
            <button
              key={c}
              aria-pressed={c === h.career}
              style={{
                backgroundImage: `linear-gradient(transparent 34%,#071419ed 88%),url(${portrait(c)})`,
              }}
              onClick={() => set({ ...preset(c), level: current.level })}
            >
              <b>{c}</b>
              {paths[c].role}
            </button>
          ))}
        </div>
      )}
      <p>{paths[h.career].cue}</p>
      <label>
        Hero name
        <input value={h.name} maxLength={40} onChange={(e) => set({ ...h, name: e.target.value })} />
      </label>
      <label>
        Pronouns
        <input value={h.pronouns} maxLength={28} onChange={(e) => set({ ...h, pronouns: e.target.value })} />
      </label>
      <label>
        What brings you here?
        <input value={h.motive} maxLength={180} onChange={(e) => set({ ...h, motive: e.target.value })} />
      </label>
      <p>
        {fixed
          ? "Your rolled scores and equipment stay the same."
          : "This replaces your current build with the standard kit and scores for this class."}{" "}
        Your private draft stays saved. Ask the DM to import the changed sheet before play.
      </p>
      <button
        className="al-gold"
        disabled={busy || h.name.trim().length < 2}
        onClick={async () => {
          if (
            await submit({
              intent: "quick",
              career: h.career,
              name: h.name,
              pronouns: h.pronouns,
              motive: h.motive,
            })
          )
            close();
        }}
      >
        Choose {h.name}
      </button>
      <HeroSheet hero={h} />
    </div>
  );
}

function HeroSheetControls({
  hero,
  busy,
  onChange,
}: {
  hero: Hero;
  busy: boolean;
  onChange?: (change: LevelChange) => Promise<void>;
}) {
  const [change, setChange] = useState<LevelChange | null>(null);
  const next = change && stepHeroLevel(hero, change);
  if (!onChange || !next || !change) {
    return (
      <div className="al-wrap">
        <button onClick={() => window.print()}>Print / Save PDF</button>
        {onChange && stepHeroLevel(hero, "lower") && (
          <button disabled={busy} onClick={() => setChange("lower")}>Level down</button>
        )}
        {onChange && stepHeroLevel(hero, "advance") && (
          <button disabled={busy} onClick={() => setChange("advance")}>Level up</button>
        )}
      </div>
    );
  }

  const before = sheet(hero);
  const after = sheet(next);
  const resourceNames = new Set([...before.resources, ...after.resources].map((r) => r.name));
  const capacities = [...resourceNames].map((name) => ({
    name,
    from: before.resources.find((r) => r.name === name)?.max ?? 0,
    to: after.resources.find((r) => r.name === name)?.max ?? 0,
  }));
  const lowering = change === "lower";
  return (
    <div className="al-box al-stack" role="group" aria-label="Confirm level change">
      <h3>{lowering ? "Lower" : "Advance"} {hero.name} to level {next.level}?</h3>
      <div className="al-wrap">
        <strong>Max HP {before.maxHp} → {after.maxHp}</strong>
        {capacities.filter((r) => r.from !== r.to).map((r) => (
          <span key={r.name}>{r.name} {r.from} → {r.to}</span>
        ))}
      </div>
      {(hero.level === 3 || next.level === 3) && (
        <p>{paths[hero.career].subclass} features {lowering ? "return at level 3" : "become available"}.</p>
      )}
      <p>
        You can reverse this change here. Scores and character choices stay the same.
        Existing encounters keep their sheets until you import the update in Set up.
      </p>
      <div className="al-wrap">
        <button disabled={busy} onClick={() => setChange(null)}>Keep level</button>
        <button className="al-gold" disabled={busy} onClick={() => void onChange(change)}>
          {busy ? "Saving…" : lowering ? "Lower level" : "Award level"}
        </button>
      </div>
    </div>
  );
}

export function HeroHall({
  campaign,
  onAccess,
}: {
  campaign: CampaignAccessSummary;
  onAccess?: (data: CampaignAccessResponse) => void;
}) {
  const [open, setOpen] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const heroes = campaign.characters.filter((c) => c.hero);
  const viewing = heroes.find((c) => c.id === open),
    dm = campaign.role === "dm";
  const choose = (id: string) => {
    setMessage("");
    setOpen(id);
  };
  const submit = async (body: object) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const data = await battleMapApi<CampaignAccessResponse>(`/api/campaigns/${campaign.id}/hero`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      onAccess?.(data);
      setMessage("Saved.");
      return data.items.find((c) => c.id === campaign.id);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  };
  if (!campaign.scoreMethod)
    return (
      <div className="alder al-wrap">
        <BookButton release={campaign.rulesRelease ?? "5.1"} />
      </div>
    );
  return (
    <div className="alder al-box al-stack">
      <small>
        Level 1–3 · 2024 rules · {campaign.scoreMethod === "roll" ? "Rolled builds" : "Standard array"}
      </small>
      <h3>{dm ? "Your first session" : "Ready to play"}</h3>
      <p>
        {dm
          ? "Choose Set up, then open the Session guide for scene cards and handouts. Import changed sheets there before play. Fresh encounters always use the latest heroes."
          : "Play the ready-made hero or build your own. Ask your DM to import changes in Set up. Open the book on the battle map for your sheet, rolls and rules."}
      </p>
      <div className="al-wrap">
        {heroes.map((c) => (
          <button key={c.id} onClick={() => choose(c.id)}>
            {c.name} · Lv {c.hero?.level} sheet
          </button>
        ))}
        {!dm && (heroes.length > 0 || !campaign.characters.length) && (
          <button className="al-gold" onClick={() => choose("builder")}>
            {campaign.heroDraft ? "Resume draft" : "Build a hero"}
          </button>
        )}
        {!dm && heroes.length > 0 && (
          <button onClick={() => choose("quick")}>
            {heroes[0].hero?.rolls.length ? "Personalize" : "Play now"}
          </button>
        )}
        <BookButton />
      </div>
      {open && (
        <Folio
          title={viewing ? "Character sheet" : open === "quick" ? "Choose your hero" : "Build a hero"}
          busy={busy}
          close={() => choose("")}
        >
          {open === "quick" && heroes[0]?.hero ? (
            <>
              {message && <p role="alert">{message}</p>}
              <QuickHero
                current={heroes[0].hero}
                busy={busy}
                close={() => choose("")}
                submit={(body) => submit({ ...body, revision: campaign.heroRevision })}
              />
            </>
          ) : viewing?.hero ? (
            <div className="al-stack">
              <HeroSheetControls
                key={viewing.id + "-" + viewing.hero.revision}
                hero={viewing.hero}
                busy={busy}
                onChange={dm ? async (intent) => {
                  const saved = await submit({
                    intent,
                    characterId: viewing.id,
                    revision: viewing.hero?.revision,
                  });
                  const hero = saved?.characters.find((c) => c.id === viewing.id)?.hero;
                  if (hero) setMessage(`${hero.name} is now level ${hero.level}.`);
                } : undefined}
              />
              {message && <p role="status">{message}</p>}
              <HeroSheet hero={viewing.hero} />
            </div>
          ) : (
            <Builder
              campaign={campaign}
              close={() => choose("")}
              submit={submit}
              busy={busy}
              message={message}
            />
          )}
        </Folio>
      )}
    </div>
  );
}
