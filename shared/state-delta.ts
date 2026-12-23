import type { EncounterState, SharedToken } from "./contracts.ts";
import type { RemoteTokenPreview } from "./live-motion.ts";

export const DELTA_STATE_HEADER = "x-state-delta";
export const STATE_DIGESTS_HEADER = "x-state-digests";
export const KNOWN_VERSION_HEADER = "x-known-version";

export const STATE_SECTION_KEYS = [
  "mapPackage",
  "mapDraft",
  "dmBriefing",
  "mapImages",
  "table",
  "journal",
  "chatMessages",
  "handouts",
  "combatActions",
  "combatRolls",
  "damageProposals",
  "annotations",
  "availableArt",
] as const;

export type StateSectionKey = typeof STATE_SECTION_KEYS[number];
export type StateSectionDigests = Partial<Record<StateSectionKey, string>>;

const SECTION_SHORT_CODES: Record<StateSectionKey, string> = {
  mapPackage: "mp",
  mapDraft: "md",
  dmBriefing: "db",
  mapImages: "mi",
  table: "tb",
  journal: "jn",
  chatMessages: "cm",
  handouts: "ho",
  combatActions: "ca",
  combatRolls: "cr",
  damageProposals: "dp",
  annotations: "an",
  availableArt: "aa",
};

const SHORT_CODE_TO_SECTION: Record<string, StateSectionKey> = Object.fromEntries(
  (Object.entries(SECTION_SHORT_CODES) as Array<[StateSectionKey, string]>).map(([k, v]) => [v, k]),
);

export type TokenMovePatch = Pick<
  SharedToken,
  "id" | "x" | "y" | "altitude" | "movementUsed" | "movementOrigin"
>;

export type EncounterStateDelta = {
  kind: "delta";
  encounter: Omit<EncounterState["encounter"], "mapPackage" | "mapDraft" | "dmBriefing" | "fogVisibility"> & {
    mapPackage?: EncounterState["encounter"]["mapPackage"];
    mapDraft?: EncounterState["encounter"]["mapDraft"];
    dmBriefing?: EncounterState["encounter"]["dmBriefing"];
    fogVisibility?: EncounterState["encounter"]["fogVisibility"];
  };
  grid?: EncounterState["grid"];
  viewer?: EncounterState["viewer"];
  undo: EncounterState["undo"];
  tokens?: EncounterState["tokens"];
  tokenPatch?: TokenMovePatch;
  spellConeHints?: EncounterState["spellConeHints"];
  annotations?: EncounterState["annotations"];
  chatMessages?: EncounterState["chatMessages"];
  handouts?: EncounterState["handouts"];
  mapImages?: EncounterState["mapImages"];
  availableArt?: EncounterState["availableArt"];
  combatActions?: EncounterState["combatActions"];
  combatRolls?: EncounterState["combatRolls"];
  damageProposals?: EncounterState["damageProposals"];
  table?: EncounterState["table"];
  journal?: EncounterState["journal"];
  digests: StateSectionDigests;
  previews?: RemoteTokenPreview[];
};

export function hashString(value: string): string {
  let hash = 2_166_136_261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16_777_619);
  }
  return (hash >>> 0).toString(36);
}

export function computeSectionDigest(value: unknown): string {
  if (value === undefined) return "u";
  if (value === null) return "n";
  return hashString(JSON.stringify(value));
}

export function computeStateDigests(state: EncounterState): StateSectionDigests {
  return {
    mapPackage: computeSectionDigest(state.encounter.mapPackage),
    mapDraft: computeSectionDigest(state.encounter.mapDraft),
    dmBriefing: computeSectionDigest(state.encounter.dmBriefing),
    mapImages: computeSectionDigest(state.mapImages),
    table: computeSectionDigest(state.table),
    journal: computeSectionDigest(state.journal),
    chatMessages: computeSectionDigest(state.chatMessages),
    handouts: computeSectionDigest(state.handouts),
    combatActions: computeSectionDigest(state.combatActions),
    combatRolls: computeSectionDigest(state.combatRolls),
    damageProposals: computeSectionDigest(state.damageProposals),
    annotations: computeSectionDigest(state.annotations),
    availableArt: computeSectionDigest(state.availableArt),
  };
}

export function encodeSectionDigestsHeader(digests: StateSectionDigests): string {
  const parts: string[] = [];
  for (const key of STATE_SECTION_KEYS) {
    const value = digests[key];
    if (value && /^[a-z0-9]{1,12}$/.test(value)) {
      parts.push(`${SECTION_SHORT_CODES[key]}=${value}`);
    }
  }
  return parts.join(";");
}

export function parseSectionDigestsHeader(header: string | null): StateSectionDigests {
  if (!header || header.length > 512) return {};
  const result: StateSectionDigests = {};
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const shortCode = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    const key = SHORT_CODE_TO_SECTION[shortCode];
    if (key && /^[a-z0-9]{1,12}$/.test(value)) {
      result[key] = value;
    }
  }
  return result;
}

export function buildEncounterStateDelta(
  fullState: EncounterState,
  knownDigests: StateSectionDigests,
  previews?: RemoteTokenPreview[],
): EncounterStateDelta {
  const digests = computeStateDigests(fullState);
  const { mapPackage, mapDraft, dmBriefing, fogVisibility, ...encounterCore } = fullState.encounter;
  const delta: EncounterStateDelta = {
    kind: "delta",
    encounter: {
      ...encounterCore,
      fogVisibility,
      ...(digests.mapPackage !== knownDigests.mapPackage ? { mapPackage } : {}),
      ...(digests.mapDraft !== knownDigests.mapDraft ? { mapDraft } : {}),
      ...(digests.dmBriefing !== knownDigests.dmBriefing ? { dmBriefing } : {}),
    },
    grid: fullState.grid,
    viewer: fullState.viewer,
    undo: fullState.undo,
    tokens: fullState.tokens,
    spellConeHints: fullState.spellConeHints,
    digests,
    ...(previews !== undefined ? { previews } : {}),
  };
  if (digests.mapImages !== knownDigests.mapImages) delta.mapImages = fullState.mapImages;
  if (digests.table !== knownDigests.table) delta.table = fullState.table;
  if (digests.journal !== knownDigests.journal) delta.journal = fullState.journal;
  if (digests.chatMessages !== knownDigests.chatMessages) delta.chatMessages = fullState.chatMessages;
  if (digests.handouts !== knownDigests.handouts) delta.handouts = fullState.handouts;
  if (digests.combatActions !== knownDigests.combatActions) delta.combatActions = fullState.combatActions;
  if (digests.combatRolls !== knownDigests.combatRolls) delta.combatRolls = fullState.combatRolls;
  if (digests.damageProposals !== knownDigests.damageProposals) delta.damageProposals = fullState.damageProposals;
  if (digests.annotations !== knownDigests.annotations) delta.annotations = fullState.annotations;
  if (digests.availableArt !== knownDigests.availableArt) delta.availableArt = fullState.availableArt;
  return delta;
}

export function applyEncounterStateDelta(
  previous: EncounterState,
  delta: EncounterStateDelta,
): EncounterState {
  const nextTokens = delta.tokenPatch
    ? previous.tokens.map((token) =>
        token.id === delta.tokenPatch!.id ? { ...token, ...delta.tokenPatch } : token,
      )
    : delta.tokens !== undefined
      ? delta.tokens
      : previous.tokens;
  return {
    table: "table" in delta ? delta.table : previous.table,
    journal: "journal" in delta ? delta.journal : previous.journal,
    encounter: {
      ...delta.encounter,
      mapPackage: "mapPackage" in delta.encounter ? delta.encounter.mapPackage! : previous.encounter.mapPackage,
      mapDraft: "mapDraft" in delta.encounter ? delta.encounter.mapDraft! : previous.encounter.mapDraft,
      dmBriefing: "dmBriefing" in delta.encounter ? delta.encounter.dmBriefing! : previous.encounter.dmBriefing,
      fogVisibility: delta.encounter.fogVisibility ?? previous.encounter.fogVisibility,
    },
    grid: delta.grid ?? previous.grid,
    viewer: delta.viewer !== undefined ? delta.viewer : previous.viewer,
    undo: delta.undo,
    tokens: nextTokens,
    spellConeHints: delta.spellConeHints !== undefined ? delta.spellConeHints : previous.spellConeHints,
    annotations: delta.annotations !== undefined ? delta.annotations : previous.annotations,
    chatMessages: delta.chatMessages !== undefined ? delta.chatMessages : previous.chatMessages,
    handouts: delta.handouts !== undefined ? delta.handouts : previous.handouts,
    mapImages: delta.mapImages !== undefined ? delta.mapImages : previous.mapImages,
    availableArt: delta.availableArt !== undefined ? delta.availableArt : previous.availableArt,
    combatActions: delta.combatActions !== undefined ? delta.combatActions : previous.combatActions,
    combatRolls: delta.combatRolls !== undefined ? delta.combatRolls : previous.combatRolls,
    damageProposals: delta.damageProposals !== undefined ? delta.damageProposals : previous.damageProposals,
  };
}

export function isEncounterStateDelta(value: unknown): value is EncounterStateDelta {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Partial<EncounterStateDelta>;
  return candidate.kind === "delta" &&
    Boolean(candidate.encounter) &&
    typeof candidate.encounter?.code === "string" &&
    Number.isFinite(candidate.encounter?.version) &&
    Boolean(candidate.undo) &&
    Boolean(candidate.digests);
}
