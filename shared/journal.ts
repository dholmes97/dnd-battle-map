import { specimen } from "./field-guide.ts";
import { abilities, sheet, signed, skills, type Hero } from "./hero.ts";
import { keptD20ForMode, type RollMode } from "./combat-rolling.ts";
import { MAX_LOG_ENTRIES } from "./resource-limits.ts";

export type Scene = {
  title: string;
  read: string;
  prompt: string;
  clue: string;
  win: string;
  miss: string;
  found: boolean;
};
export type Plan = {
  premise: string;
  cast: string;
  agreement: string;
  scenes: Scene[];
  current: number;
  revision: number;
};
export const newScene = (): Scene => ({
  title: "New scene",
  read: "",
  prompt: "",
  clue: "",
  win: "",
  miss: "",
  found: false,
});
export const emptyPlan = (): Plan => ({
  premise: "",
  cast: "",
  agreement: "",
  current: 0,
  revision: 0,
  scenes: [newScene()],
});
export type Check = {
  id: string;
  tokenId: string;
  name: string;
  test: string;
  mode: RollMode;
  private: boolean;
  dc: number | null;
  reveal: boolean;
  reason: string;
  modifier: number;
  explanation: string;
  dice: number[];
  total: number | null;
  manual: boolean;
  resolved?: boolean;
};
export type Journal = {
  plan?: Plan;
  checks: Check[];
  rulings: { id: string; text: string; private: boolean }[];
  spent: Record<string, number[]>;
};
export type JournalEvent =
  | { type: "plan"; plan: Plan }
  | { type: "ruling"; text: string; private: boolean }
  | {
      type: "request";
      tokenId: string;
      test: string;
      mode: RollMode;
      private: boolean;
      dc: number | null;
      reveal: boolean;
      reason: string;
      modifier: number;
    }
  | { type: "answer"; id: string; manual: number[] }
  | { type: "close"; id: string }
  | { type: "resource"; tokenId: string; index: number; delta: 1 | -1 }
  | { type: "rest"; tokenId: string; long: boolean }
  | { type: "refresh"; tokenId: string };

export const tests = [
  ...Object.keys(skills),
  ...abilities.map((a) => a + " check"),
  ...abilities.map((a) => a + " save"),
  "Initiative",
  "Other",
];
export function checkMath(hero: Hero | undefined, test: string, adjust: number, creatureId?: string) {
  const monster = !hero && specimen(creatureId);
  if (monster && test !== "Other") {
    const key =
      skills[test] ?? (test === "Initiative" ? "DEX" : abilities.find((a) => test.startsWith(a + " ")));
    if (key) {
      const mod = Math.floor((monster.stats[abilities.indexOf(key)] - 10) / 2);
      const bonus =
        test === "Initiative"
          ? monster.init - mod
          : monster.key === "rat" && monster.release === "5.2.1" && ["Perception", "DEX save"].includes(test)
            ? 2
            : monster.key === "wolf" && test === "Stealth"
              ? 2
              : monster.key === "wolf" && test === "Perception"
                ? monster.release === "5.2.1"
                  ? 4
                  : 2
                : 0;
      return {
        modifier: mod + bonus + adjust,
        explanation:
          key +
          " " +
          signed(mod) +
          (bonus ? " " + signed(bonus) + " training" : "") +
          (adjust ? " " + signed(adjust) + " table" : "") +
          " · SRD " +
          monster.release,
      };
    }
  }
  const s = hero && sheet(hero);
  if (!s || test === "Other") return { modifier: adjust, explanation: "Table modifier " + signed(adjust) };
  const stat = s.stats.find((a) => test.startsWith(a.key + " "));
  const skill = s.tests.find((t) => t.name === test);
  let modifier = s.initiative,
    explanation = "DEX " + signed(s.stats[1].mod) + (hero!.origin === "Criminal" ? " +2 Alert" : "");
  if (skill) {
    modifier = skill.total;
    explanation =
      skill.key +
      " " +
      signed(skill.mod) +
      (skill.bonus
        ? ` +${skill.bonus} ${skill.bonus === 4 ? "Expertise" : "proficiency"} (${skill.grant})`
        : "") +
      (skill.extra ? ` +${skill.extra} Thaumaturge` : "");
  }
  if (stat) {
    modifier = test.endsWith("save") ? stat.save : stat.mod;
    explanation = stat.key + " " + signed(stat.mod) + (modifier !== stat.mod ? " +2 save proficiency" : "");
  }
  return {
    modifier: modifier + adjust,
    explanation: explanation + (adjust ? " " + signed(adjust) + " table" : ""),
  };
}
const whole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
const validText = (s: string, n: number) => typeof s === "string" && s.length <= n;
const identifier = (v: string) =>
  typeof v === "string" && /^[\w-]{1,96}$/.test(v) && !Object.hasOwn(Object.prototype, v);
export function parseJournalEvent(raw: unknown): JournalEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as JournalEvent;
  switch (e.type) {
    case "plan": {
      const p = e.plan;
      if (
        !p ||
        !Array.isArray(p.scenes) ||
        !whole(p.scenes.length, 1, 8) ||
        !whole(p.current, 0, p.scenes.length - 1) ||
        !whole(p.revision, 0, 1000000) ||
        !validText(p.premise, 800) ||
        !validText(p.cast, 800) ||
        !validText(p.agreement, 400)
      )
        return null;
      const scenes: Scene[] = [];
      for (const s of p.scenes) {
        if (
          !s ||
          !validText(s.title, 60) ||
          ![s.read, s.prompt, s.clue, s.win, s.miss].every((v) => validText(v, 420)) ||
          typeof s.found !== "boolean"
        )
          return null;
        scenes.push({
          title: s.title,
          read: s.read,
          prompt: s.prompt,
          clue: s.clue,
          win: s.win,
          miss: s.miss,
          found: s.found,
        });
      }
      return {
        type: "plan",
        plan: {
          premise: p.premise,
          cast: p.cast,
          agreement: p.agreement,
          current: p.current,
          revision: p.revision,
          scenes,
        },
      };
    }
    case "ruling":
      return validText(e.text, 260) && e.text.trim() && typeof e.private === "boolean"
        ? { type: e.type, text: e.text.trim(), private: e.private }
        : null;
    case "request":
      return identifier(e.tokenId) &&
        tests.includes(e.test) &&
        ["normal", "advantage", "disadvantage"].includes(e.mode) &&
        typeof e.private === "boolean" &&
        typeof e.reveal === "boolean" &&
        (e.dc === null || whole(e.dc, 1, 40)) &&
        validText(e.reason, 150) &&
        whole(e.modifier, -30, 30)
        ? {
            type: e.type,
            tokenId: e.tokenId,
            test: e.test,
            mode: e.mode,
            private: e.private,
            reveal: e.reveal,
            dc: e.dc,
            reason: e.reason,
            modifier: e.modifier,
          }
        : null;
    case "answer":
      return identifier(e.id) &&
        Array.isArray(e.manual) &&
        e.manual.length <= 2 &&
        e.manual.every((n) => whole(n, 1, 20))
        ? { type: e.type, id: e.id, manual: e.manual }
        : null;
    case "close":
      return identifier(e.id) ? { type: e.type, id: e.id } : null;
    case "resource":
      return identifier(e.tokenId) && whole(e.index, 0, 12) && (e.delta === 1 || e.delta === -1)
        ? { type: e.type, tokenId: e.tokenId, index: e.index, delta: e.delta }
        : null;
    case "rest":
      return identifier(e.tokenId) && typeof e.long === "boolean"
        ? { type: e.type, long: e.long, tokenId: e.tokenId }
        : null;
    case "refresh":
      return identifier(e.tokenId) ? { type: e.type, tokenId: e.tokenId } : null;
    default:
      return null;
  }
}
export function emptyJournal(): Journal {
  return { checks: [], rulings: [], spent: {} };
}
export function projectJournal(
  j: Journal,
  dm: boolean,
  controlled: Set<string>,
  visible: Set<string>,
): Journal {
  if (dm) return j;
  return {
    rulings: j.rulings.filter((r) => !r.private),
    spent: Object.fromEntries(Object.entries(j.spent).filter(([id]) => controlled.has(id))),
    checks: j.checks
      .filter((c) => visible.has(c.tokenId) && (!c.private || controlled.has(c.tokenId)))
      .map((c) => ({
        ...c,
        dc: c.reveal ? c.dc : null,
        explanation: controlled.has(c.tokenId) ? c.explanation : "",
      })),
  };
}
export function adjustResources(
  j: Journal,
  e: Extract<JournalEvent, { type: "resource" | "rest" }>,
  h: Hero,
) {
  const list = sheet(h).resources,
    prev = j.spent[e.tokenId] ?? [];
  const spent = list.map((r, i) => {
    const used = prev[i] ?? 0;
    if (e.type === "rest") return e.long ? 0 : Math.max(0, used - (r.short ?? 0));
    return i === e.index ? Math.max(0, Math.min(r.max, used + e.delta)) : used;
  });
  return { ...j, spent: { ...j.spent, [e.tokenId]: spent } };
}
export function answerCheck(check: Check, manual: number[], die: () => number): Check | null {
  if (check.total !== null || check.resolved) return null;
  const dice = manual.length ? manual : Array.from({ length: check.mode === "normal" ? 1 : 2 }, die);
  const value = keptD20ForMode(check.mode, dice);
  return value === null ? null : { ...check, dice, total: value + check.modifier, manual: !!manual.length };
}
export function appendCheck(all: Check[], next: Check) {
  const list = [...all];
  if (list.length >= MAX_LOG_ENTRIES) {
    const index = list.findLastIndex((c) => c.resolved || c.total !== null);
    if (index < 0) return null;
    list.splice(index, 1);
  }
  return [next, ...list];
}
