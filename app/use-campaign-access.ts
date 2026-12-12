"use client";

import type { CampaignPlayerInput } from "./campaign-list";
import { useCallback, useState } from "react";
import { battleMapApi as api } from "./battle-map-api";
import type { EncounterSummary } from "./encounter-summary";
import type { JoinIdentity } from "./join-screen";
import type { CampaignAccessResponse, CampaignAccessSummary, TrashedCampaign } from "@/shared/campaigns";

export function useCampaignAccess({ setSignedInIdentity, setAppView, setError, setNotice }: {
  setSignedInIdentity: (identity: JoinIdentity) => void;
  setAppView: (view: "dashboard" | "campaigns") => void;
  setError: (error: string) => void;
  setNotice: (notice: string) => void;
}) {
  const [trash, setTrash] = useState<TrashedCampaign[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignAccessSummary[]>([]);
  const [invitedIdentities, setInvitedIdentities] = useState<JoinIdentity[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(false);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [campaignMutationPending, setCampaignMutationPending] = useState(false);

  const acceptCampaignAccess = useCallback((result: CampaignAccessResponse) => {
    setSignedInIdentity(result.identity);
    setInvitedIdentities(result.invitedIdentities);
    setCampaigns(result.items);
    setTrash(result.trash ?? []);
  }, [setSignedInIdentity]);

  const loadCampaigns = useCallback(async ({ preserveCurrent = false } = {}) => {
    if (!preserveCurrent) setCampaignsLoading(true);
    setError("");
    try {
      const result = await api<CampaignAccessResponse>("/api/campaigns");
      acceptCampaignAccess(result);
    } catch (caught) {
      if (!preserveCurrent) { setCampaigns([]); setTrash([]); }
      setError(caught instanceof Error ? caught.message : preserveCurrent
        ? "Your campaign status could not be refreshed. Please try again."
        : "Your campaigns could not be loaded. Please try again.");
    } finally {
      if (!preserveCurrent) setCampaignsLoading(false);
    }
  }, [acceptCampaignAccess, setError]);

  const selectedCampaign = campaigns.find((campaign) => campaign.id === selectedCampaignId) ?? null;

  const updateCampaignEncounter = (scenario: EncounterSummary) => {
    if (!selectedCampaignId) return;
    setCampaigns((current) => current.map((campaign) => campaign.id === selectedCampaignId
      ? { ...campaign, encounters: [scenario, ...campaign.encounters.filter((encounter) => encounter.code !== scenario.code)] }
      : campaign));
  };

  const mutate = async (
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    body: unknown,
    notice: string,
    failure: string | null,
    onSuccess?: (result: CampaignAccessResponse) => void,
  ) => {
    if (campaignMutationPending) return false;
    setCampaignMutationPending(true);
    setError("");
    try {
      const result = await api<CampaignAccessResponse>(`/api/campaigns${path}`, { method, body: JSON.stringify(body) });
      acceptCampaignAccess(result);
      onSuccess?.(result);
      setNotice(notice);
      return true;
    } catch (caught) {
      // The deletion dialog keeps its own error visible until the DM dismisses it.
      if (!failure) throw caught;
      setError(caught instanceof Error ? caught.message : failure);
      return false;
    } finally {
      setCampaignMutationPending(false);
    }
  };

  const changeCampaignTrash = async (campaign: CampaignAccessSummary | TrashedCampaign) => {
    if (campaignMutationPending) return false;
    const restoring = "deletedAt" in campaign;
    setNotice("");
    return mutate(
      restoring ? "POST" : "DELETE",
      `/${encodeURIComponent(campaign.id)}${restoring ? "/restore" : ""}`,
      restoring ? { deletedAt: campaign.deletedAt } : { name: campaign.name, confirmSlug: campaign.slug },
      restoring ? `${campaign.name} restored.` : `${campaign.name} moved to Trash.`,
      restoring ? "This campaign could not be restored." : null,
      () => { setSelectedCampaignId(null); setAppView("campaigns"); },
    );
  };

  const createCampaign = (input: { name: string; starter?: "array" | "roll"; players: CampaignPlayerInput[] }) =>
    mutate("POST", "", input, `${input.name} created.`, "The campaign could not be created.", ({ createdId }) => {
      if (createdId) { setSelectedCampaignId(createdId); setAppView("dashboard"); }
    });

  const path = selectedCampaign && `/${encodeURIComponent(selectedCampaign.id)}`;
  const renameCampaign = async (name: string) => path
    ? mutate("PATCH", path, { name }, `${name} saved.`, "The campaign name could not be saved.")
    : false;

  const addCampaignPlayer = async (input: CampaignPlayerInput) => {
    if (!selectedCampaign) return false;
    const added = invitedIdentities.find((candidate) => candidate.id === input.identityId)?.displayName ?? "Player";
    return mutate("POST", `${path}/members`, input, `${added} added to ${selectedCampaign.name}.`, "The player could not be added.");
  };

  const saveCharacterCombatAction = async (input: { characterId: string; actionId?: string; values: import("@/shared/combat-rolling").CombatActionValues }) => path
    ? mutate("POST", `${path}/actions`, input, `${input.values.name} saved.`, "The combat action could not be saved.")
    : false;

  const deleteCharacterCombatAction = async (actionId: string) => path
    ? mutate("DELETE", `${path}/actions`, { actionId }, "Combat action removed.", "The combat action could not be removed.")
    : false;

  const clearCampaigns = () => {
    setSelectedCampaignId(null);
    setCampaigns([]);
    setTrash([]);
    setInvitedIdentities([]);
  };

  return {
    campaigns, setCampaigns, selectedCampaign, setSelectedCampaignId, invitedIdentities,
    campaignsLoading, campaignMutationPending, setCampaignMutationPending,
    loadCampaigns, clearCampaigns, acceptCampaignAccess, updateCampaignEncounter,
    createCampaign, renameCampaign, addCampaignPlayer, saveCharacterCombatAction,
    deleteCharacterCombatAction, trash, changeCampaignTrash,
  };
}
