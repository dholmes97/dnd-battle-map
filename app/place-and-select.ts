import type { Dispatch, SetStateAction } from "react";
import type { EncounterSync } from "@/app/use-encounter-sync";
import type { CommandPayload, EncounterState, SharedToken } from "@/shared/contracts";

/**
 * Select a new token as soon as it is painted, so that Delete never acts on
 * the previous selection. A later choice by the viewer is left alone.
 */
export function placeAndSelectWith(
  create: EncounterSync["createTokenOptimistically"],
  select: Dispatch<SetStateAction<string | null>>,
) {
  return async <Name extends "create-token" | "create-spell-effect">(
    name: Name, payload: CommandPayload<Name>, build: (temporaryId: string) => SharedToken, success: string,
  ) => {
    let placedId = "";
    const follow = (next: string | null) => select((current) => current === placedId ? next : current);
    const confirmed = await create<{ tokenId: string; state: EncounterState }, Name>(
      name,
      payload,
      (temporaryId) => { placedId = temporaryId; select(temporaryId); return build(temporaryId); },
      success,
      (result) => follow(result.tokenId),
    );
    if (!confirmed) follow(null);
  };
}
