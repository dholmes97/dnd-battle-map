"use client";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { Release } from "@/shared/field-guide";
import { credits, adaptations, spellPages } from "@/shared/credits";
import { ModalDialog } from "./modal-dialog";
import IconActionButton from "./icon-action-button";

export function Folio({
  title,
  close,
  children,
  kicker = "Alder Crossing",
  busy = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  kicker?: string;
  busy?: boolean;
}) {
  const id = useId();
  return (
    <ModalDialog
      labelledBy={id}
      onDismiss={busy ? undefined : close}
      closeOnEscape={!busy}
      backdropClassName="alder-veil"
      dialogClassName="alder al-folio"
    >
      <header className="al-row al-head">
        <div>
          <small>{kicker}</small>
          <h2 id={id}>{title}</h2>
        </div>
        <IconActionButton
          variant="close"
          label="Close guide"
          onClick={() => {
            if (!busy) close();
          }}
        />
      </header>
      <div className="al-scroll">{children}</div>
    </ModalDialog>
  );
}
export function Credit({ release = "5.2.1" }: { release?: Release }) {
  return (
    <footer className="al-credit">
      {credits[release]} {adaptations}
    </footer>
  );
}
export function Source({
  page,
  release = "5.2.1",
  children,
}: {
  page: number;
  release?: Release;
  children?: ReactNode;
}) {
  return (
    <a target="_blank" rel="noreferrer" href={`/rules/srd-${release}.pdf#page=${page}`}>
      {children ?? `SRD ${release} · p. ${page} ↗`}
    </a>
  );
}
const quick = [
  [
    "Call a check",
    "If the outcome matters and is uncertain, choose the relevant ability. Add proficiency once when trained. Total at least the DC succeeds. A natural 1 or 20 has no special result on ordinary checks. Try DC 10 for easy, 15 for moderate, 20 for hard.",
    6,
  ],
  [
    "Advantage",
    "Roll two d20s. Keep the higher for advantage or lower for disadvantage. Multiple sources do not stack. If you have both, roll one die.",
    7,
  ],
  [
    "On your turn",
    "Move up to your speed, split around your action. Attack, Dash, Disengage, Dodge, Help, Hide, Influence, Magic, Ready, Search, Study or Utilize. A feature may also give you a bonus action. You regain your reaction at the start of your turn.",
    13,
  ],
  [
    "Leaving reach",
    "An enemy that sees you can spend a reaction to attack just before you leave its reach. Disengage to avoid this. Teleporting and most forced movement do not provoke.",
    15,
  ],
  [
    "Cover",
    "Use the best obstacle between origin and target. Half cover gives +2 to AC and DEX saves. Three-quarters gives +5. Total cover prevents direct targeting.",
    15,
  ],
  [
    "Concentration",
    "When damaged, make a Constitution save against DC 10 or half the damage rounded down, whichever is higher, capped at 30. Starting another concentration effect ends the first.",
    179,
  ],
  [
    "At zero HP",
    "Check for instant death. Otherwise fall unconscious, then make a death save at the start of your turns. A 10 or higher succeeds. Three successes stabilize you. Three failures kill you. A 1 counts twice, a 20 restores 1 HP.",
    17,
  ],
  [
    "Initiative & surprise",
    "Roll a DEX check for turn order. Surprise gives disadvantage on that roll. At this table identical monsters can share one slot and your summons always act with you.",
    13,
  ],
  [
    "Temporary HP",
    "Use temporary HP first when you take damage. They do not stack. Choose the old pool or the new one. They do not restore consciousness.",
    18,
  ],
  [
    "Cast a spell",
    "Spend at most one spell slot on a turn. Check casting time, range, verbal, somatic and material components. A costly or consumed component needs the specified item. Only one concentration effect at a time.",
    105,
  ],
  [
    "Short and long rests",
    "A short rest takes at least an hour. Spend Hit Dice to heal, adding CON to each roll. A long rest normally takes eight hours. Check interruption rules, reset resource counters and update HP separately.",
    185,
  ],
  [
    "Prone",
    "Spend half your speed to stand. While prone, attack with disadvantage. Attacks against you from within 5 ft have advantage, others have disadvantage.",
    186,
  ],
  [
    "Improvise",
    "Ask for intent, decide whether a roll helps, then say what success and failure will change. Give the next clue even on a miss, with a cost in time, noise or position. Write down a temporary ruling and return to play.",
    201,
  ],
] as const;

export function Rulebook({ release = "5.2.1" }: { release?: Release }) {
  const [version, setVersion] = useState(release),
    [query, setQuery] = useState(""),
    [index, setIndex] = useState<{ release: Release; pages: string[] }>(),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    fetch(`/rules/srd-${version}-search-v1.json`, { signal: abort.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = (await r.json()) as { pages: string[] };
        if (!abort.signal.aborted) setIndex({ release: version, pages: data.pages });
      })
      .catch(() => {
        if (!abort.signal.aborted) setIndex({ release: version, pages: [] });
      });
    return () => abort.abort();
  }, [version, retry]);
  const term = query.trim().toLowerCase();
  const pages = index?.release === version ? index.pages : undefined;
  const hits =
    term && pages
      ? pages
          .flatMap((text, i) => {
            const offset = text.toLowerCase().indexOf(term);
            if (offset === -1) return [];
            const page = i + 1,
              spell = Object.keys(spellPages).find((name) => name.toLowerCase() === term);
            const rank =
              version === "5.2.1" && spell && spellPages[spell] === page
                ? -2
                : page <= 4
                  ? 3
                  : offset < 90
                    ? -1
                    : 1;
            return [{ rank, page, text, offset }];
          })
          .sort((a, b) => a.rank - b.rank)
      : [];
  return (
    <div className="al-stack">
      <div className="al-row">
        <label>
          Rules reference
          <select value={version} onChange={(e) => setVersion(e.target.value as Release)}>
            <option value="5.2.1">2024 · SRD 5.2.1</option>
            <option value="5.1">2014 · SRD 5.1</option>
          </select>
        </label>
        <Source page={1} release={version}>
          Open full book ↗
        </Source>
      </div>
      {version !== release && <p>Comparing editions. This table uses SRD {release}.</p>}
      <label>
        Search this book
        <input
          type="search"
          value={query}
          maxLength={70}
          placeholder="Try grappling, Bless or prone…"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {!pages ? (
        <p role="status">Opening local book…</p>
      ) : !pages.length ? (
        <button onClick={() => setRetry(retry + 1)}>Retry loading the index</button>
      ) : term ? (
        <>
          <p role="status">{hits.length} matching pages · Check the PDF for tables and exact formatting.</p>
          {hits.slice(0, 40).map(({ page, text, offset }) => (
            <article className="al-box" key={page}>
              <Source page={page} release={version} />
              <p>
                …{text.slice(Math.max(0, offset - 65), offset)}
                <mark>{text.slice(offset, offset + term.length)}</mark>
                {text.slice(offset + term.length, offset + 220)}…
              </p>
            </article>
          ))}
          {hits.length > 40 && <p>Showing the first 40. Add more words to narrow the results.</p>}
        </>
      ) : (
        <>
          <div className="al-wrap">
            {[
              "Initiative",
              "Prone",
              "Incapacitated",
              "Difficult Terrain",
              "Hide",
              "Healing",
              "Short Rest",
              "Grappled",
            ].map((t) => (
              <button key={t} onClick={() => setQuery(t)}>
                {t}
              </button>
            ))}
          </div>
          {version === "5.2.1" ? (
            quick.map(([title, body, page]) => (
              <details className="al-box" key={title}>
                <summary>{title}</summary>
                <p>{body}</p>
                <Source page={page} />
              </details>
            ))
          ) : (
            <p>Use this edition for classic characters. Search for a phrase or open the original document.</p>
          )}
        </>
      )}
      <Credit release={version} />
    </div>
  );
}
export function BookButton({ release }: { release?: Release }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Rules & credits</button>
      {open && (
        <Folio title="The rulebook" kicker="Table reference" close={() => setOpen(false)}>
          <Rulebook release={release} />
        </Folio>
      )}
    </>
  );
}
