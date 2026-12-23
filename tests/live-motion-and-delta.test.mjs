import assert from "node:assert/strict";
import test from "node:test";
import { withDatabase } from "./fixtures/d1.mjs";

import {
  interpolateAngleDegrees,
  interpolateRemotePreview,
  isPreviewEventsPayload,
  LIVE_PREVIEW_BROADCAST_INTERVAL_MS,
  previewChangedSignificantly,
  previewSetFingerprint,
  shouldBroadcastPreview,
  validateLivePreviewInput,
} from "../shared/live-motion.ts";
import {
  applyEncounterStateDelta,
  buildEncounterStateDelta,
  computeStateDigests,
  encodeSectionDigestsHeader,
  isEncounterStateDelta,
  parseSectionDigestsHeader,
} from "../shared/state-delta.ts";
import {
  LIVE_POLL_MOTION_DELAY_MS,
  scheduleAfterLivePoll,
} from "../shared/live-polling.ts";
import {
  createRateLimitReservations,
  consumeRateLimitPair,
} from "../worker/adapters/d1-request-guard.ts";

function sampleState() {
  return {
    table: { dm: "Kevin", players: ["Dan", "Barry"], release: "5.1", starter: false },
    journal: { notes: [], entries: [], rulings: [] },
    encounter: {
      code: "EMBER-KEEP",
      name: "Ember Keep",
      dmBriefing: "Long DM briefing text".repeat(50),
      version: 10,
      status: "active",
      mapPackage: {
        id: "map-1",
        name: "Grand Hall",
        width: 24,
        height: 16,
        visual: { assetUrl: "/map-assets/grand-hall.jpg", pixelWidth: 3072, pixelHeight: 2048 },
        walls: [],
        portals: [],
        labels: [{ id: "l1", x: 5, y: 5, text: "Throne", visibility: "everyone" }],
        notes: [],
        fog: { mode: "off", sharedPolygon: [], walls: [], doors: [], circles: [] },
      },
      mapDraft: null,
      draftUpdatedAt: null,
      currentRound: 2,
      activeInitiativeOrder: 0,
      strictMovement: true,
      fogVisibility: { mode: "off", polygons: [] },
      updatedAt: 1_000,
    },
    grid: { width: 24, height: 16, feetPerCell: 5 },
    viewer: { id: "p-1", role: "player" },
    undo: { available: 1, redoAvailable: 0, lastAction: "token_moved", nextRedoAction: null },
    tokens: [
      {
        id: "t-1",
        name: "Dar'eleth",
        x: 4,
        y: 5,
        altitude: 0,
        artAsset: "/assets/tokens/characters/dareleth-paladin-01.png",
        kind: "character",
        size: "medium",
        speed: 30,
        flySpeed: null,
        swimSpeed: null,
        climbSpeed: null,
        burrowSpeed: null,
        armorClass: 20,
        hp: 80,
        maxHp: 100,
        temporaryHp: 0,
        healthState: "bloodied",
        hidden: false,
        summonerTokenId: null,
        initiative: 15,
        initiativeGroupId: null,
        initiativeOrder: 0,
        turnComplete: false,
        movementUsed: 0,
        movementOrigin: null,
        effects: [],
        controller: { name: "Dan" },
        controlledByViewer: true,
      },
    ],
    spellConeHints: [],
    annotations: [],
    chatMessages: Array.from({ length: 40 }, (_, i) => ({
      id: `m-${i}`,
      senderName: "Kevin",
      senderRole: "dm",
      recipientName: null,
      body: `Chat message body number ${i}`,
      showImmediately: false,
      handout: null,
      createdAt: 100 + i,
    })),
    handouts: [],
    mapImages: Array.from({ length: 15 }, (_, i) => ({
      id: `img-${i}`,
      name: `Map ${i}`,
      description: "Detailed dungeon description".repeat(10),
      biome: "dungeon",
      mood: "tense",
      assetUrl: `/map-assets/map-${i}.jpg`,
      gridWidth: 24,
      gridHeight: 16,
      pixelWidth: 3072,
      pixelHeight: 2048,
      active: true,
    })),
    availableArt: ["/assets/tokens/characters/dareleth-paladin-01.png"],
    combatActions: [],
    combatRolls: [],
    damageProposals: [],
  };
}

test("live preview validation, throttling, fingerprinting, and angle interpolation work deterministically", () => {
  const valid = validateLivePreviewInput({
    tokenId: "token-1",
    x: 4.12345,
    y: 6.98765,
    altitude: 15,
    spellConeDirection: -15,
    spellConeRange: 30,
    spellConeAngle: 60,
    spellAreaSize: "large",
  }, 24, 16);
  assert.deepEqual(valid, {
    tokenId: "token-1",
    x: 4.123,
    y: 6.988,
    altitude: 15,
    spellConeDirection: 345,
    spellConeRange: 30,
    spellConeAngle: 60,
    spellAreaSize: "large",
  });
  assert.equal(validateLivePreviewInput({ tokenId: "", x: 2, y: 2 }, 24, 16), null);
  assert.equal(validateLivePreviewInput({ tokenId: "t1", x: 25, y: 2 }, 24, 16), null);
  assert.equal(validateLivePreviewInput({ tokenId: "t1", x: 2, y: 2, spellAreaSize: "giant" }, 24, 16), null);

  const a = { tokenId: "t1", participantId: "p1", participantName: "Dan", x: 3, y: 4, altitude: 0, updatedAt: 10 };
  const b = { tokenId: "t2", participantId: "p2", participantName: "Barry", x: 8, y: 2, altitude: 5, updatedAt: 20 };
  assert.equal(previewSetFingerprint([]), "");
  assert.equal(previewSetFingerprint([a, b]), previewSetFingerprint([b, a]));
  assert.notEqual(previewSetFingerprint([a]), previewSetFingerprint([{ ...a, x: 3.1 }]));

  assert.equal(previewChangedSignificantly(valid, { ...valid, x: valid.x + 0.01 }), false);
  assert.equal(previewChangedSignificantly(valid, { ...valid, x: valid.x + 0.1 }), true);
  assert.equal(shouldBroadcastPreview(null, valid, 100), true);
  assert.equal(shouldBroadcastPreview({ preview: valid, sentAt: 100 }, { ...valid, x: valid.x + 1 }, 100 + LIVE_PREVIEW_BROADCAST_INTERVAL_MS - 1), false);
  assert.equal(shouldBroadcastPreview({ preview: valid, sentAt: 100 }, { ...valid, x: valid.x + 1 }, 100 + LIVE_PREVIEW_BROADCAST_INTERVAL_MS), true);

  assert.equal(interpolateAngleDegrees(350, 10, 0.5), 0);
  const step = interpolateRemotePreview(
    { ...a, spellConeDirection: 350 },
    { ...a, x: 5, y: 4, spellConeDirection: 10 },
    0.5,
  );
  assert.equal(step.settled, false);
  assert.equal(step.value.x, 4);
  assert.equal(step.value.spellConeDirection, 0);
  assert.equal(isPreviewEventsPayload({ kind: "previews", version: 5, previews: [a], previewHash: "abc" }), true);
  assert.equal(isPreviewEventsPayload({ kind: "delta" }), false);
});

test("state delta omits unchanged heavy sections and preserves exact object references on merge", () => {
  const base = sampleState();
  const digests = computeStateDigests(base);
  const header = encodeSectionDigestsHeader(digests);
  assert.deepEqual(parseSectionDigestsHeader(header), digests);

  const moved = {
    ...base,
    encounter: { ...base.encounter, version: 11, updatedAt: 2_000 },
    tokens: [{ ...base.tokens[0], x: 7, y: 8, movementUsed: 15 }],
  };
  const delta = buildEncounterStateDelta(moved, digests);
  assert.equal(isEncounterStateDelta(delta), true);
  assert.equal("mapPackage" in delta.encounter, false);
  assert.equal("dmBriefing" in delta.encounter, false);
  assert.equal("mapImages" in delta, false);
  assert.equal("chatMessages" in delta, false);
  assert.equal("journal" in delta, false);
  assert.ok(JSON.stringify(delta).length < JSON.stringify(moved).length * 0.25);

  const merged = applyEncounterStateDelta(base, delta);
  assert.equal(merged.encounter.version, 11);
  assert.equal(merged.tokens[0].x, 7);
  assert.equal(merged.encounter.mapPackage, base.encounter.mapPackage);
  assert.equal(merged.chatMessages, base.chatMessages);
  assert.equal(merged.mapImages, base.mapImages);
  assert.equal(merged.journal, base.journal);

  const patched = applyEncounterStateDelta(base, {
    kind: "delta",
    encounter: {
      code: base.encounter.code,
      name: base.encounter.name,
      version: 12,
      status: base.encounter.status,
      draftUpdatedAt: null,
      currentRound: base.encounter.currentRound,
      activeInitiativeOrder: base.encounter.activeInitiativeOrder,
      strictMovement: base.encounter.strictMovement,
      updatedAt: 3_000,
    },
    undo: base.undo,
    tokenPatch: { id: "t-1", x: 9, y: 10, altitude: 10, movementUsed: 25, movementOrigin: { x: 4, y: 5 } },
    digests,
  });
  assert.equal(patched.tokens[0].x, 9);
  assert.equal(patched.tokens[0].altitude, 10);
  assert.equal(patched.chatMessages, base.chatMessages);

  // Full section updates replace changed fields and preserve invalid-header rejection.
  assert.deepEqual(parseSectionDigestsHeader(null), {});
  assert.deepEqual(parseSectionDigestsHeader("invalid-segment;mp=bad value!"), {});
  assert.equal(isEncounterStateDelta(null), false);
  const changedAll = {
    ...base,
    table: { ...base.table, dm: "New DM" },
    journal: { notes: ["x"], entries: [], rulings: [] },
    encounter: {
      ...base.encounter,
      version: 13,
      dmBriefing: "Updated briefing",
      mapDraft: base.encounter.mapPackage,
      mapPackage: { ...base.encounter.mapPackage, name: "Renamed" },
    },
    chatMessages: [...base.chatMessages, { id: "m-new", senderName: "Dan", senderRole: "player", recipientName: null, body: "Hi", showImmediately: false, handout: null, createdAt: 999 }],
    handouts: [{ id: "h1", title: "Note", width: 100, height: 100, displayBytes: 10, thumbnailBytes: 5, messageCount: 0, createdAt: 1, updatedAt: 1 }],
    mapImages: [],
    combatActions: [],
    combatRolls: [],
    damageProposals: [],
    annotations: [{ id: "a1", type: "drawing", x: 1, y: 1, x2: 2, y2: 2, color: "#fff", label: null, createdBy: "p1", expiresAt: null }],
    availableArt: [],
  };
  const fullDelta = buildEncounterStateDelta(changedAll, digests, []);
  const appliedAll = applyEncounterStateDelta(base, fullDelta);
  assert.equal(appliedAll.encounter.name, base.encounter.name);
  assert.equal(appliedAll.encounter.dmBriefing, "Updated briefing");
  assert.equal(appliedAll.chatMessages.length, base.chatMessages.length + 1);
  assert.equal(appliedAll.annotations.length, 1);
  assert.equal(appliedAll.table?.dm, "New DM");
});

test("live motion polling accelerates during active remote drags and restores backoff afterwards", () => {
  assert.deepEqual(scheduleAfterLivePoll(5, false, true, "idle", "dan"), {
    unchangedPolls: 0,
    delayMs: LIVE_POLL_MOTION_DELAY_MS,
  });
  assert.deepEqual(scheduleAfterLivePoll(0, false, false, "active", "dan"), {
    unchangedPolls: 1,
    delayMs: 250,
  });
});

test("D1 reservations enforce a shared limit across independent Worker instances", async () => {
  const policy = { limit: 2, windowMs: 1_000 };
  await withDatabase(async (db) => {
    const workers = [createRateLimitReservations(), createRateLimitReservations()];
    const spend = (index, now) => workers[index](db, "global:poll", { limit: 120, windowMs: 1000 },
      "poll:client", { limit: 12, windowMs: 1000 }, now);
    for (let i = 0; i < 12; i++) assert.equal((await spend(i % 2, 1000 + i)).allowed, true);
    assert.equal((await spend(0, 1100)).allowed, false);
    assert.equal((await spend(1, 2100)).allowed, true);
    const first = await consumeRateLimitPair(db, "global:test", { limit: 10, windowMs: 1_000 }, "test:client", policy, 5_000);
    assert.equal(first.allowed, true);
    const second = await consumeRateLimitPair(db, "global:test", { limit: 10, windowMs: 1_000 }, "test:client", policy, 5_001);
    assert.equal(second.allowed, true);
    const third = await consumeRateLimitPair(db, "global:test", { limit: 10, windowMs: 1_000 }, "test:client", policy, 5_002);
    assert.equal(third.allowed, false);
    assert.equal(third.scope, "client");
  });
});
