"use client";

import { EncounterHandouts } from "@/app/chat-handouts-ui";
import type { ComponentProps } from "react";

type SetupProps = ComponentProps<typeof EncounterHandouts> & { dmBriefing: string | null };

export function EncounterSetupDetails({ dmBriefing, ...handouts }: SetupProps) {
  return <section className="encounter-setup-details" aria-labelledby="encounter-preparation-title">
    <div className="workshop-section-heading"><small>Encounter</small><strong id="encounter-preparation-title">Briefing &amp; handouts</strong></div>
    <section className="scenario-briefing" aria-labelledby="encounter-briefing-title">
      <div className="scenario-create-heading"><strong id="encounter-briefing-title">DM briefing</strong><small>Private preparation supplied with this encounter</small></div>
      {dmBriefing ? <p>{dmBriefing}</p> : <p className="is-empty">No DM briefing was provided.</p>}
    </section>
    <EncounterHandouts {...handouts} />
  </section>;
}
