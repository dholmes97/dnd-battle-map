"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { actionDamageTypes, damageBreakdown } from "@/shared/combat-rolling";
import IconActionButton from "@/app/icon-action-button";
import { Icon, UiSettingsMenu, type IconName } from "@/app/battle-map-ui";
import type { BattleMapViewport } from "@/app/battle-map-renderer";
import type { EncounterState, ParticipantSession } from "@/shared/contracts";
import type { MapPackage } from "@/shared/map-package";
import { NightfallMark } from "@/app/nightfall-mark";
import { Beyond20Diagnostics } from "@/app/beyond20-diagnostics";
import type { Beyond20Integration } from "@/app/use-beyond20-hp-sync";

export type AnnotationMode = "move" | "ping" | "drawing" | "erase" | "spotlight" | "neon-spotlight";

type CommandBarProps = {
  guide?: React.ReactNode;
  beyond20?: Beyond20Integration;
  participant: ParticipantSession;
  state: EncounterState;
  annotationMode: AnnotationMode;
  editingSharedFog: boolean;
  chatOpen: boolean;
  chatMinimized: boolean;
  chatUnreadTotal: number;
  paletteOpen: boolean;
  spellPaletteOpen: boolean;
  busy: boolean;
  viewport: BattleMapViewport;
  effectiveZoom: number;
  connection: "connecting" | "live" | "reconnecting" | "lost";
  connectionLabel: string;
  connectionTooltip: string;
  uiSettingsRef: RefObject<HTMLDetailsElement | null>;
  gridOpacity: number;
  showColoredTokenCenters: boolean;
  showHealthRings: boolean;
  sidebarOpen: boolean;
  presenting: boolean;
  durableAnnotationCount: number;
  onAnnotationMode: (mode: AnnotationMode) => void;
  onToggleFogEditor: () => void;
  onRequestClearAnnotations: () => void;
  onToggleChat: () => void;
  onToggleCreatures: () => void;
  onToggleSpells: () => void;
  onOpenDashboard: () => void;
  onHistory: (direction: "undo" | "redo") => void;
  onFit: () => void;
  onZoom: (amount: number) => void;
  onResetZoom: () => void;
  onGridOpacityChange: (value: number) => void;
  onColoredTokenCentersChange: (value: boolean) => void;
  onHealthRingsChange: (value: boolean) => void;
  onFogModeChange: (mode: MapPackage["fog"]["mode"]) => void;
  onVisionDoorChange: (doorId: string, open: boolean) => void;
  onStrictMovementChange: (enabled: boolean) => void;
  onToggleSidebar: () => void;
  onTogglePresenting: () => void;
  onCorrectTurn: (round: number, order: number) => void;
};

const tools = [
  { mode: "move", icon: "move", label: "Move tokens", shortcut: "V" },
  { mode: "ping", icon: "ping", label: "Ping map", shortcut: "P" },
  { mode: "drawing", icon: "line", label: "Draw line", shortcut: "L" },
  { mode: "erase", icon: "erase", label: "Erase line", shortcut: "E" },
  { mode: "spotlight", icon: "spotlight", label: "Arcane spotlight", shortcut: "S", dm: true },
  { mode: "neon-spotlight", icon: "neon", label: "Neon arrow", shortcut: "N", dm: true },
] satisfies { mode: AnnotationMode; icon: IconName; label: string; shortcut: string; dm?: boolean }[];

function combatOutcomeLabel(outcome: EncounterState["combatRolls"][number]["outcome"]) {
  if (outcome === "needs-ac") return "Needs ruling";
  return outcome === "hit" ? "Hit" : "Miss";
}

function proposalStatusLabel(status: EncounterState["damageProposals"][number]["status"]) {
  if (status === "pending") return "Pending approval";
  if (status === "applied") return "Damage applied";
  return "No damage applied";
}

export function BattleMapCommandBar(props: CommandBarProps) {
  const [combatLogOpen, setCombatLogOpen] = useState(false);
  const [readCombatRollIds, setReadCombatRollIds] = useState<Set<string>>(
    () => new Set(props.state.combatRolls.map((roll) => roll.id)),
  );
  const [roundEditorOpen, setRoundEditorOpen] = useState(false);
  const [roundDraft, setRoundDraft] = useState("");
  const [activeOrderDraft, setActiveOrderDraft] = useState(0);
  const [menu, setMenu] = useState<"tools" | "place" | "table" | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const dismissMenu = () => {
    bar.current?.querySelector<HTMLButtonElement>(`[aria-controls="menu-${menu}"]`)?.focus();
    setMenu(null);
  };

  const { participant, state } = props;
  const zoomPercentage = Math.round(props.effectiveZoom * 100);
  const initiativeOrders = [
    ...new Set(state.tokens.flatMap((token) => (token.initiativeOrder === null ? [] : [token.initiativeOrder]))),
  ].sort((a, b) => a - b);
  const canCorrectTurn = participant.role === "dm" && state.encounter.status !== "setup" && initiativeOrders.length > 0;
  const correctedRound = /^\d+$/.test(roundDraft) && Number(roundDraft) >= 1 ? Number(roundDraft) : null;
  const unreadCombatRollCount = combatLogOpen
    ? 0
    : state.combatRolls.filter((roll) => !readCombatRollIds.has(roll.id)).length;
  const markCombatRollsRead = useCallback(() => {
    setReadCombatRollIds((current) => {
      const unreadRollIds = state.combatRolls.flatMap((roll) => (current.has(roll.id) ? [] : [roll.id]));
      if (unreadRollIds.length === 0) return current;
      const next = new Set(current);
      unreadRollIds.forEach((rollId) => next.add(rollId));
      return next;
    });
  }, [state.combatRolls]);
  const toggleCombatLog = () => {
    markCombatRollsRead();
    setCombatLogOpen((open) => !open);
    setRoundEditorOpen(false);
  };
  const closeCombatLog = () => {
    if (combatLogOpen) markCombatRollsRead();
    setCombatLogOpen(false);
  };
  // Dismiss only the top layer. A blocking dialog owns focus while it is open.
  useEffect(() => {
    if (!menu && !combatLogOpen && !roundEditorOpen) return;
    const root = bar.current;
    const outside = (event: Event) => {
      if (!(event.target instanceof Element) || event.target.closest('[aria-modal="true"], dialog') || root?.inert)
        return;
      if (menu && !event.target.closest(`[data-menu="${menu}"]`)) setMenu(null);
      if (roundEditorOpen && !event.target.closest(".round-menu")) setRoundEditorOpen(false);
      if (combatLogOpen && !event.target.closest(".combat-log-menu")) {
        markCombatRollsRead();
        setCombatLogOpen(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || root?.inert || root?.querySelector("details[open]"))
        return;
      if (combatLogOpen) {
        markCombatRollsRead();
        setCombatLogOpen(false);
        root?.querySelector<HTMLButtonElement>('[aria-controls="combat-log-panel"]')?.focus();
      } else if (roundEditorOpen) {
        setRoundEditorOpen(false);
        root?.querySelector<HTMLButtonElement>("button.round-counter")?.focus();
      } else if (menu) {
        root?.querySelector<HTMLButtonElement>(`[aria-controls="menu-${menu}"]`)?.focus();
        setMenu(null);
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [menu, combatLogOpen, roundEditorOpen, markCombatRollsRead]);

  const toggle = (next: NonNullable<typeof menu>) => {
    closeCombatLog();
    setRoundEditorOpen(false);
    setMenu(menu === next ? null : next);
  };
  const toolMode = props.editingSharedFog
    ? "Fog"
    : {
        move: "Tools",
        ping: "Ping",
        drawing: "Draw",
        erase: "Erase",
        spotlight: "Spotlight",
        "neon-spotlight": "Arrow",
      }[props.annotationMode];

  return (
    <div className="command-bar" ref={bar} aria-label="Map tools and encounter status">
      <button
        type="button"
        className="encounter-identity"
        aria-label="Back to campaign home"
        title={state.encounter.name + " · Campaign home"}
        onClick={props.onOpenDashboard}
      >
        <NightfallMark />
        <strong>{state.encounter.name}</strong>
      </button>
      <div
        className={`connection-pill connection-${props.connection}`}
        data-tooltip={props.connectionTooltip}
        role="status"
        aria-live="polite"
      >
        <span className="connection-dot" />
        <em>{props.connectionLabel}</em>
        <span className="visually-hidden">{props.connectionTooltip}</span>
      </div>

      <div className="command-tools">
        <button
          type="button"
          className="mobile-move"
          aria-label="Switch to movement"
          aria-pressed={props.annotationMode === "move" && !props.editingSharedFog}
          onClick={() => props.onAnnotationMode("move")}
        >
          <Icon name="move" />
          Move
        </button>
        <div data-menu="tools">
          <button
            type="button"
            className="bar-launcher"
            aria-label="Tactical tools"
            aria-expanded={menu === "tools"}
            aria-controls="menu-tools"
            data-active={toolMode !== "Tools"}
            onClick={() => toggle("tools")}
          >
            <Icon name="pointer" />
            <span>{toolMode}</span>
            <Icon name="angle" />
          </button>
          <div
            id="menu-tools"
            className="command-flyout"
            role="group"
            aria-label="Tactical tools"
            hidden={menu !== "tools"}
          >
            <div className="flyout-title">
              Tactical tools
              <IconActionButton variant="close" label="Close tactical tools" onClick={dismissMenu} />
            </div>
            {tools.map(({ mode, icon, label, shortcut, dm }) =>
              dm && participant.role !== "dm" ? null : (
                <button
                  key={mode}
                  type="button"
                  className={`icon-tool${props.annotationMode === mode ? " tool-active" : ""}`}
                  aria-label={label}
                  aria-pressed={props.annotationMode === mode}
                  aria-keyshortcuts={shortcut}
                  onClick={() => {
                    dismissMenu();
                    props.onAnnotationMode(mode);
                  }}
                >
                  <Icon name={icon} />
                  <span>{label}</span>
                  <kbd>{shortcut}</kbd>
                </button>
              ),
            )}
            {participant.role === "dm" && state.encounter.mapPackage?.fog.mode === "shared" ? (
              <button
                className={`icon-tool${props.editingSharedFog ? " tool-active" : ""}`}
                aria-label="Edit shared fog"
                data-tooltip="Edit shared fog corners"
                aria-pressed={props.editingSharedFog}
                onClick={() => {
                  dismissMenu();
                  props.onToggleFogEditor();
                }}
              >
                <Icon name="fog" />
                <span>Edit shared fog</span>
              </button>
            ) : null}
            {participant.role === "dm" ? (
              <button
                className="icon-tool"
                aria-label={
                  props.durableAnnotationCount > 0
                    ? `Clear ${props.durableAnnotationCount} ${props.durableAnnotationCount === 1 ? "drawing" : "drawings"}`
                    : "No drawings to clear"
                }
                data-tooltip="Clear durable drawings"
                disabled={props.durableAnnotationCount === 0}
                onClick={props.onRequestClearAnnotations}
              >
                <Icon name="clear" />
                <span>Clear drawings</span>
                <kbd>{props.durableAnnotationCount}</kbd>
              </button>
            ) : null}
          </div>
        </div>
        <div data-menu="place">
          <button
            type="button"
            className="bar-launcher"
            data-active={props.paletteOpen || props.spellPaletteOpen}
            aria-expanded={menu === "place"}
            aria-controls="menu-place"
            onClick={() => toggle("place")}
          >
            <Icon name="plus" />
            <span>Place</span>
            <Icon name="angle" />
          </button>
          <div
            id="menu-place"
            className="command-flyout"
            role="group"
            aria-label="Map content"
            hidden={menu !== "place"}
          >
            <div className="flyout-title">
              Place
              <IconActionButton variant="close" label="Close placement menu" onClick={dismissMenu} />
            </div>
            <button
              className={`icon-tool${props.paletteOpen ? " tool-active" : ""}`}
              aria-label="Creature palette"
              data-tooltip="Creature palette"
              aria-pressed={props.paletteOpen}
              onClick={() => {
                dismissMenu();
                props.onToggleCreatures();
              }}
            >
              <Icon name="creatures" />
              <span>Creature palette</span>
            </button>
            <button
              className={`icon-tool${props.spellPaletteOpen ? " tool-active" : ""}`}
              aria-label="Spell effects"
              data-tooltip="Spell effects"
              aria-pressed={props.spellPaletteOpen}
              onClick={() => {
                dismissMenu();
                props.onToggleSpells();
              }}
            >
              <Icon name="spells" />
              <span>Spell effects</span>
            </button>
          </div>
        </div>
        <button
          className="icon-tool roster-toggle"
          aria-label={props.sidebarOpen ? "Hide encounter panel" : "Show encounter panel"}
          data-tooltip={"Encounter panel — \\"}
          aria-expanded={props.sidebarOpen}
          onClick={props.onToggleSidebar}
        >
          <Icon name="sidebar" />
          <span>Roster</span>
        </button>
        <UiSettingsMenu
          menuRef={props.uiSettingsRef}
          participant={participant}
          state={state}
          gridOpacity={props.gridOpacity}
          showColoredTokenCenters={props.showColoredTokenCenters}
          showHealthRings={props.showHealthRings}
          onGridOpacityChange={props.onGridOpacityChange}
          onColoredTokenCentersChange={props.onColoredTokenCentersChange}
          onHealthRingsChange={props.onHealthRingsChange}
          onFogModeChange={props.onFogModeChange}
          onVisionDoorChange={props.onVisionDoorChange}
          onStrictMovementChange={props.onStrictMovementChange}
        />
      </div>
      <div className="toolbar-popover-anchor round-menu">
        {participant.role === "dm" ? (
          <button
            type="button"
            className={`round-counter${roundEditorOpen ? " tool-active" : ""}`}
            aria-label={
              canCorrectTurn
                ? `Round ${state.encounter.currentRound}, correct turn`
                : state.encounter.currentRound > 0
                  ? `Current round ${state.encounter.currentRound}`
                  : "Combat has not started"
            }
            aria-controls={canCorrectTurn ? "round-editor-panel" : undefined}
            aria-expanded={canCorrectTurn ? roundEditorOpen : undefined}
            data-tooltip={canCorrectTurn ? "Correct round and active turn" : undefined}
            disabled={!canCorrectTurn}
            onClick={() => {
              const opening = !roundEditorOpen;
              setRoundEditorOpen(opening);
              if (opening) {
                setRoundDraft(String(Math.max(1, state.encounter.currentRound)));
                setActiveOrderDraft(state.encounter.activeInitiativeOrder ?? initiativeOrders[0]);
              }
              closeCombatLog();
            }}
          >
            {state.encounter.currentRound > 0 ? (
              <>
                <span>Round</span>
                <strong>{state.encounter.currentRound}</strong>
              </>
            ) : (
              <span>Setup</span>
            )}
          </button>
        ) : (
          <div
            className="round-counter"
            aria-label={
              state.encounter.currentRound > 0
                ? `Current round ${state.encounter.currentRound}`
                : "Combat has not started"
            }
          >
            {state.encounter.currentRound > 0 ? (
              <>
                <span>Round</span>
                <strong>{state.encounter.currentRound}</strong>
              </>
            ) : (
              <span>Setup</span>
            )}
          </div>
        )}
        {roundEditorOpen && canCorrectTurn ? (
          <section id="round-editor-panel" className="toolbar-popover round-editor-panel" aria-label="Correct turn">
            <header>
              <span>
                <small>Combat position</small>
                <strong>Correct turn</strong>
              </span>
              <IconActionButton
                variant="close"
                label="Close turn correction"
                onClick={() => setRoundEditorOpen(false)}
              />
            </header>
            <div className="turn-correction">
              <label>
                Round
                <input
                  aria-label="Correct round"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={roundDraft}
                  onChange={(event) => setRoundDraft(event.target.value.replace(/\D/g, "").slice(0, 4))}
                />
              </label>
              <label>
                Active group
                <select
                  aria-label="Correct active group"
                  value={activeOrderDraft}
                  onChange={(event) => setActiveOrderDraft(Number(event.target.value))}
                >
                  {initiativeOrders.map((order) => (
                    <option key={order} value={order}>
                      #{order + 1}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="round-editor-apply"
                disabled={correctedRound === null}
                onClick={() => {
                  if (correctedRound === null) return;
                  props.onCorrectTurn(correctedRound, activeOrderDraft);
                  setRoundEditorOpen(false);
                }}
              >
                Apply correction
              </button>
            </div>
          </section>
        ) : null}
      </div>
      <div className="command-utilities" data-menu="table">
        <button
          type="button"
          className="mobile-menu"
          aria-label="Table menu"
          aria-controls="menu-table"
          aria-expanded={menu === "table"}
          onClick={() => toggle("table")}
        >
          <Icon name="menu" />
          {unreadCombatRollCount > 0 ? <span className="combat-log-count">{unreadCombatRollCount}</span> : null}
        </button>
        <div id="menu-table" className="utility-list" data-expanded={menu === "table"}>
          {props.guide}
          <div className="toolbar-popover-anchor combat-log-menu">
            <button
              type="button"
              className={`icon-tool${combatLogOpen ? " tool-active" : ""}`}
              aria-label={
                unreadCombatRollCount > 0
                  ? `Combat Log, ${unreadCombatRollCount} unread ${unreadCombatRollCount === 1 ? "roll" : "rolls"}`
                  : "Combat Log"
              }
              aria-controls="combat-log-panel"
              aria-expanded={combatLogOpen}
              data-tooltip="Combat Log"
              onClick={toggleCombatLog}
            >
              <Icon name="combatLog" />
              <span className="utility-caption">Combat Log</span>
              {unreadCombatRollCount > 0 ? (
                <span className="combat-log-count" aria-hidden="true">
                  {Math.min(99, unreadCombatRollCount)}
                </span>
              ) : null}
            </button>
            {combatLogOpen ? (
              <section id="combat-log-panel" className="toolbar-popover combat-log-panel" aria-label="Combat Log">
                <header>
                  <span>
                    <small>Combat Log</small>
                    <strong>
                      {state.combatRolls.length
                        ? `${state.combatRolls.length} ${state.combatRolls.length === 1 ? "roll" : "rolls"}`
                        : "No rolls yet"}
                    </strong>
                  </span>
                  <IconActionButton variant="close" label="Close Combat Log" onClick={closeCombatLog} />
                </header>
                <div className="combat-log-scroll">
                  {state.combatRolls.length ? (
                    <ol>
                      {state.combatRolls.map((roll) => {
                        const proposal = state.damageProposals.find((item) => item.rollId === roll.id);
                        return (
                          <li key={roll.id}>
                            <strong>
                              {roll.attackerName} → {roll.targetName}
                            </strong>
                            <span>{roll.action.name}</span>
                            <small>
                              {combatOutcomeLabel(roll.outcome)}
                              {roll.damageTotal === null
                                ? ""
                                : ` · ${roll.damageTotal} ${roll.rollPrivacy === "dm-summary" ? "damage" : actionDamageTypes(roll.action)}`}
                              {proposal ? ` · ${proposalStatusLabel(proposal.status)}` : ""}
                            </small>
                            {roll.damageTotal !== null &&
                            roll.rollPrivacy !== "dm-summary" &&
                            roll.action.extraDamage?.length ? (
                              <small>
                                {damageBreakdown(roll.action, roll.damageDice, roll.outcome === "critical")
                                  .map((part) => `${part.total} ${part.damageType}`)
                                  .join(" + ")}
                              </small>
                            ) : null}
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <p>No combat rolls have been made.</p>
                  )}
                </div>
              </section>
            ) : null}
          </div>

          <Beyond20Diagnostics key={`${participant.id}:${state.encounter.code}`} integration={props.beyond20} />
          <button
            className={`icon-tool${props.presenting ? " tool-active" : ""}`}
            aria-label="Presentation mode"
            data-tooltip="Presentation mode — F"
            aria-pressed={props.presenting}
            onClick={() => {
              setMenu(null);
              props.onTogglePresenting();
            }}
          >
            <Icon name="present" />
            <span className="utility-caption">Present</span>
          </button>
          <div className="map-tool-group" role="group" aria-label="Action history">
            <button
              className="icon-tool"
              aria-label="Undo last action"
              data-tooltip="Undo — Ctrl/Cmd + Z"
              onClick={() => props.onHistory("undo")}
              disabled={props.busy || state.undo.available === 0}
            >
              <Icon name="undo" />
            </button>
            <button
              className="icon-tool"
              aria-label="Redo last action"
              data-tooltip="Redo — Ctrl + Y or Cmd + Shift + Z"
              onClick={() => props.onHistory("redo")}
              disabled={props.busy || state.undo.redoAvailable === 0}
            >
              <Icon name="redo" />
            </button>
          </div>

          <div className="map-tool-group viewport-tools" role="group" aria-label="Map view">
            <button
              className={`icon-tool${props.viewport.fit ? " tool-active" : ""}`}
              aria-label="Fit whole map"
              data-tooltip="Fit whole map — 0"
              aria-pressed={props.viewport.fit}
              onClick={props.onFit}
            >
              <Icon name="fit" />
            </button>
            <button
              className="icon-tool"
              aria-label="Zoom out"
              data-tooltip="Zoom out — minus"
              onClick={() => props.onZoom(-0.5)}
            >
              <Icon name="zoomOut" />
            </button>
            <button
              className="zoom-value"
              aria-label={`Reset zoom to 100%, currently ${zoomPercentage}%`}
              data-tooltip="Reset zoom to 100%"
              onClick={props.onResetZoom}
            >
              {zoomPercentage}%
            </button>
            <button
              className="icon-tool"
              aria-label="Zoom in"
              data-tooltip="Zoom in — plus"
              onClick={() => props.onZoom(0.5)}
            >
              <Icon name="zoomIn" />
            </button>
          </div>
        </div>
      </div>
      <button
        className={`icon-tool chat-launcher${props.chatOpen ? " tool-active" : ""}`}
        aria-label={props.chatUnreadTotal > 0 ? `Chat, ${props.chatUnreadTotal} unread messages` : "Chat"}
        data-tooltip="Chat"
        aria-pressed={props.chatOpen}
        onClick={props.onToggleChat}
      >
        <Icon name="chat" />
        <span className="chat-text">Chat</span>
        {props.chatUnreadTotal > 0 ? (
          <span className="chat-unread-badge" aria-hidden="true">
            {Math.min(99, props.chatUnreadTotal)}
          </span>
        ) : null}
      </button>
    </div>
  );
}
