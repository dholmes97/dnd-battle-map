import { orderedInitiativeGroups } from "../shared/initiative-domain.ts";
import type { InitiativeToken } from "./ports/initiative-combat-repository.ts";

export function initiativeOrder(tokens: InitiativeToken[], activeLeaderIds: string[] = []) {
  const groups = orderedInitiativeGroups(tokens.map((token) => ({
    id: token.id,
    name: token.name,
    initiative: token.initiative,
    initiativeGroupId: token.initiative_group_id,
    summonerTokenId: token.summoner_token_id,
  }))).map((group) => group.map((token) => token.id));
  const active = new Set(activeLeaderIds);
  const activeOrder = Math.max(0, groups.findIndex((group) => group.some((id) => active.has(id))));
  return { groups, activeOrder };
}
