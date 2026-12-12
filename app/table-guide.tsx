"use client";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { emptyJournal, emptyPlan, adjustResources, type JournalEvent, type Plan } from "@/shared/journal";
import { sheet } from "@/shared/hero";
import type { EncounterState, SharedToken } from "@/shared/contracts";
import type { EncounterSync } from "./use-encounter-sync";
import { Rulebook } from "./rulebook";
import { SessionPlanner, Bestiary, type RecordEvent } from "./session-planner";
import { StoryCards, type UploadCard } from "./story-cards";
import { TableChecks, Rulings } from "./table-checks";
import { HeroSheet } from "./hero-sheet";
import IconActionButton from "./icon-action-button";

function MapSheet({
  tokens,
  record,
  state,
  setup,
}: {
  tokens: SharedToken[];
  record: RecordEvent;
  state: EncounterState;
  setup: boolean;
}) {
  const [id, setId] = useState(""),
    [confirm, setConfirm] = useState("");
  const actor = tokens.find((t) => t.id === id) ?? tokens[0];
  if (!actor?.hero)
    return <p>This party uses external character sheets. Enter a total modifier for checks and saves.</p>;
  const h = actor.hero,
    s = sheet(h),
    spent = state.journal?.spent[actor.id] ?? [];
  const rest = (long: boolean) => record({ type: "rest", long, tokenId: actor.id });
  return (
    <div className="al-stack">
      <div className="al-wrap">
        {tokens.map((t) => (
          <button
            key={t.id}
            aria-pressed={t.id === actor.id}
            onClick={() => {
              setId(t.id);
              setConfirm("");
            }}
          >
            {t.name}
            {t.newerSheet ? " ↑" : ""}
          </button>
        ))}
      </div>
      <h3>
        {actor.name} · {actor.hp}/{actor.maxHp} HP
      </h3>
      {setup && (
        <div className="al-box">
          <small>Encounter copy · v{h.revision}</small>
          {actor.newerSheet ? (
            <>
              <p>
                New campaign sheet available. Import replaces this token’s name, portrait, size, AC and speed.
                It restores full HP and resources and clears temporary HP. Position and effects stay.
              </p>
              {state.encounter.status !== "setup" ? (
                <p>Imports are available before combat.</p>
              ) : confirm === "import" ? (
                <>
                  <button onClick={() => setConfirm("")}>Keep current</button>{" "}
                  <button
                    className="al-gold"
                    onClick={async () => {
                      if (await record({ type: "refresh", tokenId: actor.id })) setConfirm("");
                    }}
                  >
                    Confirm import
                  </button>
                </>
              ) : (
                <button onClick={() => setConfirm("import")}>Import latest sheet</button>
              )}
            </>
          ) : (
            <p>Up to date. Reopen setup after someone updates their hero.</p>
          )}
        </div>
      )}
      {!setup && (
        <>
          <small>Resources remaining</small>
          {s.resources.map((r, i) => (
            <div key={r.name} className="al-row">
              <span>
                {r.name} · {r.max - (spent[i] ?? 0)}/{r.max}
              </span>
              <div className="al-wrap">
                {([1, -1] as const).map((delta) => (
                  <button
                    key={delta}
                    disabled={delta === 1 ? spent[i] >= r.max : !spent[i]}
                    aria-label={(delta === 1 ? "Spend " : "Restore ") + r.name}
                    onClick={() => void record({ type: "resource", tokenId: actor.id, index: i, delta })}
                  >
                    {delta === 1 ? "Use" : "+"}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <p>
            Track uses here after taking an action. Rests restore eligible counters only. Handle healing,
            conditions and Arcane Recovery manually. Fresh encounters start full.
          </p>
          {confirm === "long" || confirm === "short" ? (
            <div className="al-wrap">
              <button onClick={() => setConfirm("")}>Cancel</button>
              <button
                className="al-gold"
                onClick={async () => {
                  if (await rest(confirm === "long")) setConfirm("");
                }}
              >
                Confirm {confirm} rest
              </button>
            </div>
          ) : (
            <div className="al-wrap">
              <button onClick={() => setConfirm("short")}>Short rest</button>
              <button onClick={() => setConfirm("long")}>Long rest</button>
            </div>
          )}
        </>
      )}
      <HeroSheet hero={h} />
    </div>
  );
}

function optimistic(current: EncounterState, e: JournalEvent): EncounterState {
  const j = current.journal ?? emptyJournal();
  switch (e.type) {
    case "resource":
    case "rest": {
      const h = current.tokens.find((t) => t.id === e.tokenId)?.hero;
      return h ? { ...current, journal: adjustResources(j, e, h) } : current;
    }
    case "plan":
      return { ...current, journal: { ...j, plan: e.plan } };
    case "close":
      return {
        ...current,
        journal: { ...j, checks: j.checks.map((c) => (c.id === e.id ? { ...c, resolved: true } : c)) },
      };
    case "ruling":
      return { ...current, journal: { ...j, rulings: [{ ...e, id: "pending" }, ...j.rulings] } };
    default:
      return current;
  }
}
export function TableGuide({
  state,
  sync,
  upload,
  setup = false,
}: {
  state: EncounterState;
  sync: EncounterSync;
  upload: UploadCard;
  setup?: boolean;
}) {
  const j = state.journal ?? emptyJournal(),
    dm = state.viewer?.role === "dm";
  const [draft, save] = useState<Plan>();
  const plan = draft ?? j.plan ?? emptyPlan();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(dm ? "Scenes" : state.table?.starter ? "Sheets" : "Checks");
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const opener = useRef<HTMLButtonElement>(null);
  const actors = state.tokens.filter((t) => t.kind !== "spell-effect");
  const mine = actors.filter((t) => dm || t.controlledByViewer);
  const pending = j.checks.filter(
    (c) => c.total === null && !c.resolved && mine.some((t) => t.id === c.tokenId),
  );
  const newest = j.checks.find((c) => c.total !== null);
  const [seen, setSeen] = useState(newest?.id);
  const fresh = newest && newest.id !== seen;
  const tabs = [
    ...(dm ? ["Scenes", "Handouts"] : []),
    ...(setup ? [] : ["Checks"]),
    ...(mine.some((t) => t.hero) ? ["Sheets"] : []),
    ...(dm ? ["Creatures"] : []),
    "Rules",
    "Rulings",
  ];
  const current = tabs.includes(tab) ? tab : tabs[0];
  const select = (next: string) => {
    setTab(next);
    setNotice("");
    if (next === "Checks") setSeen(newest?.id);
  };
  const close = () => {
    setOpen(false);
    setSeen(newest?.id);
    opener.current?.focus();
  };
  const record: RecordEvent = async (event) => {
    if (busy) return false;
    setBusy(true);
    setNotice("Saving…");
    try {
      const result = await sync.runOptimisticCommand(
        "journal",
        { event },
        (s) => optimistic(s, event),
        undefined,
        undefined,
        false,
      );
      setNotice(result ? "Saved." : "Could not save. Check the map message and try again.");
      return !!result;
    } finally {
      setBusy(false);
    }
  };
  const scene = plan.scenes[plan.current];
  const label = setup ? "Session guide" : "Table guide";
  return (
    <>
      <button
        ref={opener}
        className={setup ? "al-guide-open" : "icon-tool al-tome"}
        title={label}
        aria-label={label}
        aria-expanded={open}
        onClick={() => {
          if (open) close();
          else {
            if (!setup && (pending.length || fresh)) select("Checks");
            setOpen(true);
          }
        }}
      >
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <path d="M12 6Q7 2 2 4v15q5-2 10 1 5-3 10-1V4q-5-2-10 2v14M5 8l4 1m-4 3 4 1m6-4 4-1m-4 5 4-1" />
        </svg>
        {setup ? "Session guide" : <><span>Table</span>{(pending.length > 0 || fresh) && <b>{pending.length || "!"}</b>}</>}
      </button>
      {!open &&
        !setup &&
        !!pending.length &&
        !dm &&
        createPortal(
          <div className="alder al-prompt" role="status">
            <button
              onClick={() => {
                select("Checks");
                setOpen(true);
              }}
            >
              Roll {pending[0].test} · {pending[0].name} →
            </button>
          </div>,
          document.body,
        )}
      {open &&
        createPortal(
          <aside
            className="alder al-drawer"
            aria-label={label}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Escape" && !busy) close();
            }}
          >
            <header className="al-stack">
              <div className="al-row">
                <div>
                  <small>
                    {dm ? "Dungeon Master" : "Player"} · SRD {state.table?.release}
                  </small>
                  <h2>{label}</h2>
                </div>
                <IconActionButton label="Close guide" variant="close" onClick={close} />
              </div>
              <nav className="al-wrap">
                {tabs.map((t) => (
                  <button key={t} aria-pressed={t === current} onClick={() => select(t)}>
                    {t}
                    {t === "Checks" && pending.length ? ` (${pending.length})` : ""}
                    {t === "Scenes" && draft ? " •" : ""}
                  </button>
                ))}
              </nav>
              {notice && <p role="status">{notice}</p>}
            </header>
            <div key={current} className="al-scroll">
              <fieldset disabled={busy}>
                {current === "Scenes" && dm && (
                  <SessionPlanner
                    plan={plan}
                    save={save}
                    record={record}
                    setup={setup}
                    onHandout={() => select("Handouts")}
                    onCheck={() => select("Checks")}
                  />
                )}
                {current === "Handouts" && dm && (
                  <StoryCards scene={scene} upload={upload} state={state} sync={sync} setup={setup} />
                )}
                {current === "Checks" && <TableChecks j={j} actors={actors} dm={dm} record={record} />}
                {current === "Sheets" && (
                  <MapSheet tokens={mine.filter((t) => t.hero)} record={record} state={state} setup={setup} />
                )}
                {current === "Creatures" && dm && <Bestiary state={state} />}
                {current === "Rules" && <Rulebook release={state.table?.release} />}
                {current === "Rulings" && <Rulings j={j} dm={dm} record={record} />}
              </fieldset>
            </div>
          </aside>,
          document.body,
        )}
    </>
  );
}
