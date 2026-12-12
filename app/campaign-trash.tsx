"use client";

import { useState } from "react";
import { CAMPAIGN_RETENTION_DAYS, type CampaignAccessSummary, type TrashedCampaign } from "@/shared/campaigns";
import { TrashIcon } from "./icon-action-button";
import { ModalDialog } from "./modal-dialog";

const encounterCount = (count: number) => `${count} encounter${count === 1 ? "" : "s"}`;

export function CampaignDeletion({ campaign, pending, onDelete }: {
  campaign: CampaignAccessSummary;
  pending: boolean;
  onDelete: () => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState("");
  const close = () => setOpen(false);
  const confirm = async () => {
    setFailure("");
    try {
      if (await onDelete()) close();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Unable to move this campaign to Trash.");
    }
  };
  return (
    <section className="campaign-deletion">
      <div>
        <h3>Delete campaign</h3>
        <p>{campaign.slug} · {encounterCount(campaign.encounters.length)}</p>
      </div>
      <button type="button" className="danger-button" disabled={pending}
        onClick={() => { setFailure(""); setOpen(true); }}>
        <TrashIcon /> Delete campaign
      </button>
      {open && (
        <ModalDialog labelledBy="trash-title" describedBy="trash-details" closeOnBackdrop={false}
          closeOnEscape={!pending} onDismiss={close}>
          <div className="eyebrow">Campaign · {campaign.slug}</div>
          <h2 id="trash-title">Delete {campaign.name}?</h2>
          <p id="trash-details">
            Everyone will lose access to this party and its {encounterCount(campaign.encounters.length)}.
            Open sessions will end. You can restore the campaign, including its characters, chat and handouts,
            from My Campaigns → Trash for {CAMPAIGN_RETENTION_DAYS} days. After that, deletion is permanent.
          </p>
          {failure && <p className="form-error" role="alert">{failure}</p>}
          <div className="button-row">
            <button type="button" className="secondary-button" data-dialog-initial-focus disabled={pending}
              onClick={close}>Keep campaign</button>
            <button type="button" className="danger-button" disabled={pending} onClick={() => void confirm()}>
              {pending ? "Moving…" : "Move to Trash"}
            </button>
          </div>
        </ModalDialog>
      )}
    </section>
  );
}

export function CampaignTrash({ items, pending, onRestore }: {
  items: TrashedCampaign[];
  pending: boolean;
  onRestore: (campaign: TrashedCampaign) => void;
}) {
  if (!items.length) return null;
  return (
    <details className="campaign-trash">
      <summary>Trash ({items.length})</summary>
      {items.map((item) => (
        <article key={item.id}>
          <div>
            <strong>{item.name}</strong>
            <small>{item.slug} · {encounterCount(item.encounterCount)}</small>
            <small>Restore before {new Date(item.expiresAt).toLocaleString(undefined, {
              dateStyle: "medium", timeStyle: "short",
            })}</small>
          </div>
          <button type="button" className="campaign-create-button" disabled={pending}
            aria-label={`Restore ${item.name} (${item.slug})`} onClick={() => onRestore(item)}>Restore</button>
        </article>
      ))}
    </details>
  );
}
