export const TOKEN_COLUMNS = `id, name, x, y, art_asset, kind, size, speed, fly_speed, swim_speed,
  climb_speed, burrow_speed, armor_class, hp, max_hp, temporary_hp, catalog_creature_id, is_hidden,
  summoner_token_id, campaign_character_id, initiative, initiative_group_id, initiative_order, turn_complete,
  movement_used, altitude, movement_origin_x, movement_origin_y, owner_participant_id, owner_name`;

export const ACTION_SELECT = `SELECT cap.id, cap.campaign_character_id, cap.creature_catalog_id, cap.name,
  cap.resolution_mode, cap.attack_bonus, cap.attack_kind, cap.damage_dice_count, cap.damage_die_size,
  cap.damage_modifier, cap.damage_type, cap.reach_feet, cap.range_feet, cap.manual_rider,
  cap.manual_rider_text, cap.alternate_damage_json, cap.extra_damage_json, cap.source_kind,
  cap.source_ref, cap.sort_order, cap.is_enabled, cap.created_at, cap.updated_at
  FROM combat_action_profiles cap`;
