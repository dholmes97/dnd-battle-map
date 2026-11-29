import assert from "node:assert/strict";
import test from "node:test";
import { spellArtUsesAnimation } from "../shared/battle-map-animation.ts";
import { parseCommandRequest } from "../shared/command-parser.ts";
import { DEFAULT_SPELL_CONE, pointInSpellCone, resizeSpellAreaFromDrag, resizeSpellConeAngle, rotateSpellConeDirection, spellAreaResizeOffset, spellEffectById } from "../shared/spell-effects.ts";

test("Spell Cone is a static sector measured from its tip in map units", () => {
  const spell = spellEffectById("spell-cone");
  assert.equal(spell.name, "Spell Cone");
  assert.equal(spell.shape, "cone");
  assert.equal(spellArtUsesAnimation(spell.artAsset), false);
  const east = DEFAULT_SPELL_CONE;
  assert.equal(pointInSpellCone(east, 5, 6, 0), true);
  assert.equal(pointInSpellCone(east, 5, 6.01, 0), false);
  assert.equal(pointInSpellCone(east, 5, 3, 3), true);
  assert.equal(pointInSpellCone(east, 5, 3, 3.01), false);
  assert.equal(pointInSpellCone(east, 5, -2, 0), false);
  const north = { ...east, directionDegrees: 359 };
  assert.equal(pointInSpellCone(north, 5, 0, -6), true);
  assert.equal(pointInSpellCone(north, 5, 0, 6), false);
  assert.equal(pointInSpellCone(north, 5, 0, 0), true);
});

test("the command parser bounds cone geometry and rejects non-numeric values", () => {
  const base = { command: "update-token", tokenId: "cone" };
  assert.deepEqual(parseCommandRequest({ ...base, spellCone: DEFAULT_SPELL_CONE }), {
    ok: true,
    request: { command: "update-token", payload: { tokenId: "cone", spellCone: DEFAULT_SPELL_CONE } },
  });
  for (const changes of [{ rangeFeet: 301 }, { rangeFeet: "30" }, { angleDegrees: 0 }, { angleDegrees: 181 }, { directionDegrees: 360 }, { directionDegrees: 2.5 }]) {
    assert.equal(parseCommandRequest({ ...base, spellCone: { ...DEFAULT_SPELL_CONE, ...changes } }).ok, false);
  }
  assert.equal(parseCommandRequest({ ...base, spellConeDirection: 0 }).ok, true);
  assert.equal(parseCommandRequest({ ...base, spellConeDirection: 360 }).ok, false);
  assert.equal(parseCommandRequest({ ...base, spellCone: DEFAULT_SPELL_CONE, spellConeDirection: 180 }).ok, false);
  assert.deepEqual(parseCommandRequest({ ...base, spellConeAngle: 100 }), {
    ok: true,
    request: { command: "update-token", payload: { tokenId: "cone", spellConeAngle: 100 } },
  });
  for (const spellConeAngle of [0, 181, 2.5, "90", null]) {
    assert.equal(parseCommandRequest({ ...base, spellConeAngle }).ok, false);
  }
  assert.equal(parseCommandRequest({ ...base, spellCone: DEFAULT_SPELL_CONE, spellConeAngle: 100 }).ok, false);
});

test("cone spread drags preserve an off-center grab, handle either side, and respect angle limits", () => {
  const east = DEFAULT_SPELL_CONE;
  assert.equal(resizeSpellConeAngle(east, 1, { x: 2, y: 1 }, { x: 4, y: 2 }), 90);
  assert.equal(resizeSpellConeAngle(east, -1, { x: 2, y: -2 }, { x: 2, y: 0 }), 1);
  assert.equal(resizeSpellConeAngle(east, 1, { x: 2, y: 2 }, { x: -2, y: 2 }), 180);
  const west = { ...east, directionDegrees: 270 };
  assert.equal(resizeSpellConeAngle(west, -1, { x: -1, y: 1 }, { x: -1, y: -0.1 }), 1);
});

test("circle and square resizing projects onto the corner diagonal and snaps to supported footprints", () => {
  for (const shape of ["circle", "square"]) {
    const step = spellAreaResizeOffset(shape, "medium").x;
    assert.equal(resizeSpellAreaFromDrag(shape, "large", { x: step, y: -step }), "large");
    assert.equal(resizeSpellAreaFromDrag(shape, "large", { x: step, y: step }), "huge");
    assert.equal(resizeSpellAreaFromDrag(shape, "large", { x: -step, y: -step }), "medium");
    assert.equal(resizeSpellAreaFromDrag(shape, "huge", { x: 10, y: 10 }), "gargantuan");
    assert.equal(resizeSpellAreaFromDrag(shape, "huge", { x: -10, y: -10 }), "medium");
  }
});

test("relative corner rotation preserves the initial grip and wraps north", () => {
  assert.equal(rotateSpellConeDirection(90, { x: 1, y: 1 }, { x: 2, y: 2 }), 90);
  assert.equal(rotateSpellConeDirection(315, { x: 1, y: 0 }, { x: 0, y: 1 }), 45);
  assert.equal(rotateSpellConeDirection(45, { x: 0, y: 1 }, { x: 1, y: 0 }), 315);
});
