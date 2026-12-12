"use client";

import Image from "next/image";
import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import { Icon } from "@/app/battle-map-ui";
import type { RosterRow } from "@/app/encounter-sidebar";
import type { EncounterState, ParticipantSession, SharedToken } from "@/shared/contracts";
import { SPELL_EFFECT_KIND } from "@/shared/spell-effects";

export function canLaunchAttack(token: SharedToken, participant: ParticipantSession, state: EncounterState) {
  return (
    token.controlledByViewer &&
    token.kind !== SPELL_EFFECT_KIND &&
    (participant.role === "dm" || state.combatActions.some((action) => action.applicableTokenIds.includes(token.id)))
  );
}

function Portrait({ token }: { token: SharedToken }) {
  if (token.kind === SPELL_EFFECT_KIND) return <Icon name="spells" />;
  return token.artAsset ? (
    <Image src={token.artAsset} width={56} height={56} alt="" unoptimized />
  ) : (
    <span aria-hidden="true">{token.name.slice(0, 1)}</span>
  );
}

type DockProps = {
  rows: RosterRow[];
  token: SharedToken | null;
  activeOrder: number | null;
  onSelect: (token: SharedToken) => void;
  onActions: (token: SharedToken) => void;
  children: React.ReactNode;
};

export function EncounterDock({ rows, token, activeOrder, onSelect, onActions, children }: DockProps) {
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = rail.current;
    const active = strip?.querySelector<HTMLButtonElement>('[aria-current="step"]');
    if (!strip || !active) return;
    strip.scrollLeft = active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
  }, [activeOrder]);

  return (
    <footer className="encounter-dock" aria-label="Turn controls">
      {token ? (
        <button
          type="button"
          className="dock-hero"
          onClick={() => onActions(token)}
          aria-label={`Actions for ${token.name}`}
        >
          <span className="dock-portrait">
            <Portrait token={token} />
          </span>
          <span className="dock-caption">
            <strong>{token.name}</strong>
            <small>
              {token.hp !== null && token.maxHp !== null ? `${token.hp}/${token.maxHp} HP` : "Details"}
              {token.armorClass != null ? ` · AC ${token.armorClass}` : ""}
              {token.kind !== SPELL_EFFECT_KIND ? ` · ${token.speed} ft` : ""}
            </small>
          </span>
          <Icon name="angle" />
        </button>
      ) : (
        <span />
      )}
      <div className="turns" ref={rail} role="group" aria-label="Initiative portraits">
        {rows.map((row) => {
          if (row.type === "token" && row.grouped) return null;
          const member =
            row.type === "token" ? row.token : (row.tokens.find((item) => !item.summonerTokenId) ?? row.tokens[0]);
          const name = row.type === "group" ? `${row.label} × ${row.tokens.length}` : member.name;
          const label = member.initiative === null ? name : `${name} · Initiative ${member.initiative}`;
          return (
            <button
              key={row.type === "token" ? member.id : row.key}
              type="button"
              className="dock-portrait"
              aria-current={activeOrder !== null && member.initiativeOrder === activeOrder ? "step" : undefined}
              aria-label={label}
              title={label}
              onClick={() => onSelect(member)}
            >
              <Portrait token={member} />
              <b>{member.initiative ?? "–"}</b>
            </button>
          );
        })}
      </div>
      <div className="dock-turn">{children}</div>
    </footer>
  );
}

export type QuickAction = "attack" | "spell" | "effect" | "hp" | "details";
export type ActionPosition = { x: number; y: number };

export function TokenWheel({
  token,
  point,
  canAttack,
  onChoose,
  onClose,
}: {
  token: SharedToken;
  point: ActionPosition;
  canAttack: boolean;
  onChoose: (action: QuickAction) => void;
  onClose: () => void;
}) {
  const wheel = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const element = wheel.current;
    if (document.activeElement instanceof HTMLElement && !element?.contains(document.activeElement)) {
      previousFocus.current = document.activeElement;
    }
    element?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !element?.contains(event.target)) onClose();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [onClose]);
  function navigate(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.stopPropagation();
      event.preventDefault();
      onClose();
      previousFocus.current?.focus({ preventScroll: true });
      return;
    }
    const keys = ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"];
    const index = keys.indexOf(event.key);
    if (index !== -1) {
      event.preventDefault();
      wheel.current?.querySelectorAll("button")[index]?.focus();
    }
  }
  return (
    <div
      className="token-wheel"
      ref={wheel}
      role="group"
      aria-label={`Quick actions for ${token.name}`}
      style={{ "--anchor-x": `${point.x}%`, "--anchor-y": `${point.y}%` } as CSSProperties}
      onKeyDown={navigate}
    >
      <button type="button" disabled={!canAttack} onClick={() => onChoose("attack")}>
        <span>
          <Icon name="attack" />
          Attack
        </span>
      </button>
      <button type="button" onClick={() => onChoose("spell")}>
        <span>
          <Icon name="spells" />
          Spell
        </span>
      </button>
      <button type="button" onClick={() => onChoose("effect")}>
        <span>
          <Icon name="effect" />
          Effect
        </span>
      </button>
      <button type="button" disabled={token.hp === null || token.maxHp === null} onClick={() => onChoose("hp")}>
        <span>
          <Icon name="heart" />
          HP
        </span>
      </button>
      <button
        type="button"
        aria-label={`Inspect ${token.name}`}
        title="Open token details"
        onClick={() => onChoose("details")}
      >
        <Portrait token={token} />
        <small>Details</small>
      </button>
    </div>
  );
}
