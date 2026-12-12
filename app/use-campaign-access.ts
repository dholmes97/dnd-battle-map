"use client";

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

  const changeCampaignTrash = async (campaign: CampaignAccessSummary | TrashedCampaign) => {
    if (campaignMutationPending) return false;
    const restoring = "deletedAt" in campaign;
    setCampaignMutationPending(true);
    setError(""); setNotice("");
    try {
      const result = await api<CampaignAccessResponse>(
        `/api/campaigns/${encodeURIComponent(campaign.id)}${restoring ? "/restore" : ""}`,
        {
          method: restoring ? "POST" : "DELETE",
          body: JSON.stringify(restoring
            ? { deletedAt: campaign.deletedAt }
            : { name: campaign.name, confirmSlug: campaign.slug }),
        },
      );
      acceptCampaignAccess(result);
      setSelectedCampaignId(null);
      setAppView("campaigns");
      setNotice(restoring ? `${campaign.name} restored.` : `${campaign.name} moved to Trash.`);
      return true;
    } catch (caught) {
      if (!restoring) throw caught;
      setError(caught instanceof Error ? caught.message : "This campaign could not be restored.");
      return false;
    } finally { setCampaignMutationPending(false); }
  };

  const createCampaign = async (input: { name: string; players: Array<{ identityId: string; character: { name: string; className: string; maxHp: number; armorClass: number; speed: number } | null }> }) => {
    if (campaignMutationPending) return false;
    setCampaignMutationPending(true); setError("");
    try {
      const result = await api<CampaignAccessResponse>("/api/campaigns", { method: "POST", body: JSON.stringify(input) });
      acceptCampaignAccess(result);
      if (result.createdId) { setSelectedCampaignId(result.createdId); setAppView("dashboard"); }
      setNotice(`${input.name} created.`);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The campaign could not be created.");
      return false;
    } finally { setCampaignMutationPending(false); }
  };

  const renameCampaign = async (name: string) => {
    if (!selectedCampaign || campaignMutationPending) return false;
    setCampaignMutationPending(true); setError("");
    try {
      const result = await api<CampaignAccessResponse>(`/api/campaigns/${encodeURIComponent(selectedCampaign.id)}`, { method: "PATCH", body: JSON.stringify({ name }) });
      acceptCampaignAccess(result);
      setNotice(`${name} saved.`);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The campaign name could not be saved.");
      return false;
    } finally { setCampaignMutationPending(false); }
  };

  const addCampaignPlayer = async (input: { identityId: string; character: { name: string; className: string; maxHp: number; armorClass: number; speed: number } | null }) => {
    if (!selectedCampaign || campaignMutationPending) return false;
    setCampaignMutationPending(true); setError("");
    try {
      const result = await api<CampaignAccessResponse>(`/api/campaigns/${encodeURIComponent(selectedCampaign.id)}/members`, { method: "POST", body: JSON.stringify(input) });
      acceptCampaignAccess(result);
      const added = invitedIdentities.find((candidate) => candidate.id === input.identityId)?.displayName ?? "Player";
      setNotice(`${added} added to ${selectedCampaign.name}.`);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The player could not be added.");
      return false;
    } finally { setCampaignMutationPending(false); }
  };

  const saveCharacterCombatAction = async (input: { characterId: string; actionId?: string; values: import("@/shared/combat-rolling").CombatActionValues }) => {
    if (!selectedCampaign || campaignMutationPending) return false;
    setCampaignMutationPending(true); setError("");
    try {
      const result = await api<CampaignAccessResponse>(`/api/campaigns/${encodeURIComponent(selectedCampaign.id)}/actions`, {
        method: "POST", body: JSON.stringify(input),
      });
      acceptCampaignAccess(result); setNotice(`${input.values.name} saved.`); return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The combat action could not be saved."); return false;
    } finally { setCampaignMutationPending(false); }
  };

  const deleteCharacterCombatAction = async (actionId: string) => {
    if (!selectedCampaign || campaignMutationPending) return false;
    setCampaignMutationPending(true); setError("");
    try {
      const result = await api<CampaignAccessResponse>(`/api/campaigns/${encodeURIComponent(selectedCampaign.id)}/actions`, {
        method: "DELETE", body: JSON.stringify({ actionId }),
      });
      acceptCampaignAccess(result); setNotice("Combat action removed."); return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The combat action could not be removed."); return false;
    } finally { setCampaignMutationPending(false); }
  };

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
