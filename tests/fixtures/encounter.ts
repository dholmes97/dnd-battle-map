import type { EncounterState, ParticipantSession, SharedToken } from "@/shared/contracts";

export const participant: ParticipantSession = {
  id: "participant-1", name: "Dan", role: "player", sessionSecret: "session-secret",
};

export function createToken(overrides: Partial<SharedToken> = {}): SharedToken {
  return {
    id: "token-1",
    name: "Dar'eleth",
    artAsset: null,
    kind: "character",
    size: "medium",
    speed: 30,
    flySpeed: null,
    swimSpeed: null,
    climbSpeed: null,
    burrowSpeed: null,
    armorClass: 16,
    hp: 24,
    maxHp: 24,
    temporaryHp: 0,
    healthState: "unharmed",
    hidden: false,
    summonerTokenId: null,
    initiative: 15,
    initiativeGroupId: null,
    initiativeOrder: 0,
    turnComplete: false,
    altitude: 0,
    movementUsed: 0,
    movementOrigin: null,
    effects: [],
    controller: { name: "Dan" },
    controlledByViewer: true,
    x: 6,
    y: 6,
    ...overrides,
  };
}

export function createEncounter(
  viewer: ParticipantSession,
  tokens: SharedToken[],
  encounter: Partial<EncounterState["encounter"]> = {},
): EncounterState {
  return {
    encounter: {
      code: "TEST", name: "Test encounter", status: "active", version: 1, updatedAt: 1,
      dmBriefing: null, mapPackage: null, mapDraft: null, draftUpdatedAt: null,
      currentRound: 1, activeInitiativeOrder: 0, strictMovement: false,
      fogVisibility: { mode: "off", polygons: [] },
      ...encounter,
    },
    grid: { width: 24, height: 16, feetPerCell: 5 },
    viewer: { id: viewer.id, role: viewer.role },
    undo: { available: 0, redoAvailable: 0, lastAction: null, nextRedoAction: null },
    tokens, annotations: [], combatActions: [], combatRolls: [], damageProposals: [],
    chatMessages: [], handouts: [], mapImages: [], availableArt: [],
  };
}
