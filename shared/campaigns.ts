import type { Role } from "./contracts";
import type { CombatActionProfile } from "./combat-rolling";

export const TRUSTED_IDENTITIES = Object.freeze([
  { id: "identity-dan", displayName: "Dan" },
  { id: "identity-barry", displayName: "Barry" },
  { id: "identity-scott", displayName: "Scott" },
  { id: "identity-kevin", displayName: "Kevin" },
] as const);

export type HumanIdentity = {
  id: string;
  displayName: string;
  loginEmail?: string;
  canCreateCampaigns?: boolean;
  canUseQaSessions?: boolean;
};

export type CampaignCharacterSummary = {
  hero?: import("./hero").Hero;
  id: string;
  name: string;
  className: string;
  artAsset: string | null;
  size?: string;
  speed?: number;
  armorClass?: number;
  maxHp?: number;
  combatActions?: CombatActionProfile[];
};

export type CampaignMemberSummary = {
  canProvisionScenarios?: boolean;
  membershipId: string;
  identity: HumanIdentity;
  role: Role;
  characters: CampaignCharacterSummary[];
};

export type CampaignAccessSummary = {
  scoreMethod?: "array" | "roll";
  rulesRelease?: import("./field-guide").Release;
  heroDraft?: import("./hero").Hero;
  heroRevision?: number;
  id: string;
  slug: string;
  name: string;
  canProvisionScenarios?: boolean;
  membershipId: string;
  role: Role;
  characters: CampaignCharacterSummary[];
  members?: CampaignMemberSummary[];
  encounters: Array<{
    code: string;
    name: string;
    status: "setup" | "active" | "paused";
    updatedAt: number;
  }>;
};

export type CampaignAccessResponse = {
  createdId?: string;
  identity: HumanIdentity;
  invitedIdentities: HumanIdentity[];
  items: CampaignAccessSummary[];
};

export function trustedIdentity(identityId: string): HumanIdentity | null {
  return TRUSTED_IDENTITIES.find((identity) => identity.id === identityId) ?? null;
}
