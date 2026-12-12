import { validateCombatActionValues, type CombatActionProfile, type CombatActionValues } from "../shared/combat-rolling.ts";
import type { CombatActionProfileRow } from "./ports/combat-roll-repository.ts";

export function actionValues(row: CombatActionProfileRow): CombatActionValues | null {
  let alternateDamage: unknown = null;
  let extraDamage: unknown = [];
  try { extraDamage = JSON.parse(row.extra_damage_json ?? "[]"); } catch { return null; }
  try { alternateDamage = row.alternate_damage_json ? JSON.parse(row.alternate_damage_json) : null; } catch { return null; }
  return validateCombatActionValues({
    name: row.name,
    resolutionMode: row.resolution_mode,
    attackBonus: row.attack_bonus,
    attackKind: row.attack_kind,
    damage: { count: row.damage_dice_count, sides: row.damage_die_size, modifier: row.damage_modifier },
    damageType: row.damage_type,
    reachFeet: row.reach_feet,
    rangeFeet: row.range_feet,
    manualRider: Boolean(row.manual_rider),
    manualRiderText: row.manual_rider_text,
    alternateDamage,
    extraDamage,
  });
}

export function combatActionFromRow(row: CombatActionProfileRow): CombatActionProfile | null {
  const values = actionValues(row);
  const ownerType = row.campaign_character_id ? "character" as const : "creature" as const;
  const ownerId = row.campaign_character_id ?? row.creature_catalog_id;
  return values && ownerId ? {
    ...values,
    id: row.id,
    ownerType,
    ownerId,
    applicableTokenIds: [],
    source: ownerType === "character" ? "character" : "creature-catalog",
    enabled: Boolean(row.is_enabled),
    sortOrder: row.sort_order,
  } : null;
}
