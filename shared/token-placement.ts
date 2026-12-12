import type { MapPoint, ParticipantSession, SharedToken } from "./contracts.ts";
import type { CreatureTemplate } from "./creature-library.ts";
import { DEFAULT_SPELL_CONE, SPELL_EFFECT_KIND, type SpellEffectDefinition } from "./spell-effects.ts";

export function placementName(tokens: SharedToken[], item: CreatureTemplate | SpellEffectDefinition) {
  const count = tokens.filter((token) =>
    token.artAsset === item.artAsset && ("defaultHp" in item || token.kind === SPELL_EFFECT_KIND),
  ).length;
  return count ? `${item.name} ${count + 1}` : item.name;
}

// The drag preview and the provisional token share the same shape and visibility.
// Only the server assigns a durable ID, ownership and turn order.
export function placementToken(
  id: string,
  item: CreatureTemplate | SpellEffectDefinition,
  point: MapPoint,
  participant: ParticipantSession,
  summoner?: SharedToken,
): SharedToken {
  const creature = "defaultHp" in item ? item : null;
  const cone = "shape" in item && item.shape === "cone";
  return {
    id, name: item.name, artAsset: item.artAsset, size: item.size, x: point.x, y: point.y,
    kind: creature ? (summoner ? "summon" : "monster") : SPELL_EFFECT_KIND,
    speed: creature?.defaultSpeed ?? 0,
    flySpeed: creature?.speeds.fly ?? null,
    swimSpeed: creature?.speeds.swim ?? null,
    climbSpeed: creature?.speeds.climb ?? null,
    burrowSpeed: creature?.speeds.burrow ?? null,
    armorClass: creature?.armorClass ?? null,
    hp: creature?.defaultHp ?? null,
    maxHp: creature?.defaultHp ?? null,
    temporaryHp: 0, healthState: null,
    ...(cone ? { spellCone: DEFAULT_SPELL_CONE } : {}),
    hidden: cone && participant.role === "dm",
    summonerTokenId: summoner?.id ?? null,
    initiative: summoner?.initiative ?? null,
    initiativeOrder: summoner?.initiativeOrder ?? null,
    initiativeGroupId: null, turnComplete: false,
    altitude: 0, movementUsed: 0, movementOrigin: null, effects: [],
    controller: summoner?.controller ?? { name: participant.name },
    controlledByViewer: true,
  };
}
