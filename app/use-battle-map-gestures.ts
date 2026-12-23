"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SetStateAction,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { AnnotationMode } from "@/app/battle-map-command-bar";
import type {
  BattleMapViewport as Viewport,
  PlacementPreview,
  SpellPlacementPreview,
  TokenPreview,
} from "@/app/battle-map-renderer";
import {
  clampMapPoint,
  clampViewport,
  drawingAtPoint,
  viewportGeometry,
  zoomViewportAt,
} from "@/shared/battle-map-geometry";
import type { CreatureTemplate } from "@/shared/creature-library";
import { tokenRadiusCells } from "@/shared/creature-library";
import type {
  EncounterState,
  MapPoint,
  ParticipantSession,
  SharedAnnotation,
  SharedToken,
} from "@/shared/contracts";
import { insertSharedFogPoint } from "@/shared/fog-of-war";
import { stepAltitude } from "@/shared/token-altitude";
import {
  moveSpatialPoint,
  nearestSpatialItem,
  spatialCoordinateAnnouncement,
  spatialKeyboardIntent,
} from "@/shared/spatial-keyboard";
import type { LivePreviewPayload } from "@/shared/live-motion";
import {
  DEFAULT_SPELL_CONE,
  MAX_SPELL_CONE_RANGE_FEET,
  spellConeFrontOffset,
  spellConeBoundaryDistance,
  SPELL_CONE_HANDLE_RADIUS_PX,
  SPELL_EFFECT_KIND,
  pointInSpellCone,
  resizeSpellAreaFromDrag,
  resizeSpellConeAngle,
  rotateSpellConeDirection,
  spellAreaHalfExtent,
  spellAreaResizeOffset,
  spellConeCornerOffsets,
  spellConeGeometry,
  spellConeSpreadHandles,
  spellEffectByArt,
  spellEffectById,
  type SpellEffectDefinition,
  type SpellAreaSize,
  type SpellCone,
} from "@/shared/spell-effects";

type TokenDragGesture = {
  kind: "move";
  pointerId: number;
  tokenId: string;
  origin: MapPoint;
  latest: MapPoint;
  grabOffset: MapPoint;
  altitude: number;
  allowAltitude: boolean;
};

type ConeEdit = { kind: "rotate" } | { kind: "range" } | { kind: "spread"; side: -1 | 1 };

type SpellShapeGesture = {
  pointerId: number;
  tokenId: string;
  origin: MapPoint;
  altitude: number;
  startVector: MapPoint;
} & (
  | { kind: "cone"; edit: ConeEdit; cone: SpellCone }
  | { kind: "area"; shape: "circle" | "square"; size: SharedToken["size"] }
);

type PanGesture = {
  pointerId: number;
  clientX: number;
  clientY: number;
  viewport: Viewport;
};

type FogVertexGesture = {
  pointerId: number;
  vertexIndex: number;
  polygon: MapPoint[];
};

type KeyboardTokenMove = {
  tokenId: string;
  origin: MapPoint;
  latest: MapPoint;
  altitude: number;
  allowAltitude: boolean;
};

type SafariGestureEvent = Event & {
  scale: number;
  clientX: number;
  clientY: number;
};

type SafariZoomGesture = {
  viewport: Viewport;
  zoom: number;
  width: number;
  height: number;
  focusX: number;
  focusY: number;
};

type TouchPoint = {
  clientX: number;
  clientY: number;
};

type TouchZoomGesture = {
  pointerIds: [number, number];
  viewport: Viewport;
  zoom: number;
  width: number;
  height: number;
  distance: number;
  focusX: number;
  focusY: number;
};

type UseBattleMapGesturesInput = {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  state: EncounterState | null;
  participant: ParticipantSession | null;
  movementEnabled: boolean;
  annotationMode: AnnotationMode;
  creatures: CreatureTemplate[];
  armedCreatureId: string | null;
  armedSpellId: string | null;
  playerCharacter: SharedToken | null;
  selectedTokenId: string | null;
  canMoveToken: (token: SharedToken) => boolean;
  isTokenPendingCreation: (tokenId: string) => boolean;
  setNotice: Dispatch<SetStateAction<string>>;
  onSelectToken: (tokenId: string) => void;
  onSelectMapNote: (noteId: string) => void;
  onArmCreature: (creatureId: string | null) => void;
  onArmSpell: (spellId: string | null) => void;
  onPlaceCreature: (creature: CreatureTemplate, point: MapPoint) => void | Promise<void>;
  onPlaceSpellEffect: (spell: SpellEffectDefinition, point: MapPoint) => void | Promise<void>;
  onMoveToken: (tokenId: string, point: MapPoint & { altitude: number }) => void | Promise<void>;
  onRotateSpellCone: (token: SharedToken, directionDegrees: number) => void;
  onResizeSpellCone: (token: SharedToken, rangeFeet: number) => void;
  onSetSpellConeAngle: (token: SharedToken, angleDegrees: number) => void;
  onResizeSpellEffect: (token: SharedToken, spell: SpellEffectDefinition, size: SpellAreaSize) => void;
  onAddAnnotation: (type: AnnotationMode, start: MapPoint, end?: MapPoint) => void | Promise<void>;
  onRemoveAnnotation: (annotation: SharedAnnotation) => void;
  onUpdateSharedFog: (polygon: MapPoint[]) => void;
  onAttackTarget: (tokenId: string, anchor: { x: number; y: number }) => boolean;
  onPreviewChange?: (preview: LivePreviewPayload | null, options?: { committed?: boolean; tokenId?: string }) => void;
};

let nativeDragGhost: HTMLCanvasElement | null = null;

function pointerToMap(
  canvas: HTMLCanvasElement,
  state: EncounterState,
  viewport: Viewport,
  clientX: number,
  clientY: number,
  radius?: number | null,
) {
  const rect = canvas.getBoundingClientRect();
  const geometry = viewportGeometry(viewport, state, rect.width, rect.height);
  const point = {
    x: geometry.panX + (clientX - rect.left - geometry.offsetX) / geometry.cellSize,
    y: geometry.panY + (clientY - rect.top - geometry.offsetY) / geometry.cellSize,
  };
  return radius === null ? point : clampMapPoint(state.grid, point, radius);
}

function coneEditAtPoint(cone: SpellCone, feetPerCell: number, point: MapPoint, hitRadius: number, creatureHit: boolean): ConeEdit | null {
  const geometry = spellConeGeometry(cone, feetPerCell);
  const handles: { offset: MapPoint; edit: ConeEdit }[] = [
    { offset: spellConeFrontOffset(cone, feetPerCell), edit: { kind: "range" } },
  ];
  if (!creatureHit) {
    for (const offset of spellConeCornerOffsets(geometry)) handles.push({ offset, edit: { kind: "rotate" } });
    for (const offset of spellConeSpreadHandles(geometry)) handles.push({ offset, edit: { kind: "spread", side: offset.side } });
  }
  let nearest: ConeEdit | null = null;
  const distanceToTip = Math.hypot(point.x, point.y);
  let nearestDistance = Math.min(hitRadius, distanceToTip);
  for (const { offset, edit } of handles) {
    const distance = Math.hypot(point.x - offset.x, point.y - offset.y);
    if (distance < nearestDistance) { nearest = edit; nearestDistance = distance; }
  }
  if (nearest) return nearest;
  if (!creatureHit && distanceToTip > hitRadius * 2 &&
      spellConeBoundaryDistance(cone, feetPerCell, point) <= hitRadius) return { kind: "rotate" };
  return null;
}

function suppressNativeDragGhost(dataTransfer: DataTransfer) {
  if (!nativeDragGhost) {
    const ghost = document.createElement("canvas");
    ghost.width = 1;
    ghost.height = 1;
    ghost.getContext("2d")?.fillRect(0, 0, 1, 1);
    Object.assign(ghost.style, {
      position: "fixed",
      top: "-2px",
      left: "-2px",
      width: "1px",
      height: "1px",
      opacity: "0.01",
      pointerEvents: "none",
    });
    document.body.appendChild(ghost);
    nativeDragGhost = ghost;
  }
  dataTransfer.setDragImage(nativeDragGhost, 0, 0);
}

export function useBattleMapGestures({
  canvasRef,
  state,
  participant,
  movementEnabled,
  annotationMode,
  creatures,
  armedCreatureId,
  armedSpellId,
  playerCharacter,
  selectedTokenId,
  canMoveToken,
  isTokenPendingCreation,
  setNotice,
  onSelectToken,
  onSelectMapNote,
  onArmCreature,
  onArmSpell,
  onPlaceCreature,
  onPlaceSpellEffect,
  onMoveToken,
  onRotateSpellCone,
  onResizeSpellCone,
  onSetSpellConeAngle,
  onResizeSpellEffect,
  onAddAnnotation,
  onRemoveAnnotation,
  onUpdateSharedFog,
  onAttackTarget,
  onPreviewChange,
}: UseBattleMapGesturesInput) {
  const [preview, setPreview] = useState<TokenPreview | null>(null);
  const [dragOrigin, setDragOrigin] = useState<MapPoint | null>(null);
  const [dragging, setDragging] = useState(false);
  const [placementPreview, setPlacementPreview] = useState<PlacementPreview | null>(null);
  const [spellPlacementPreview, setSpellPlacementPreview] = useState<SpellPlacementPreview | null>(null);
  const [viewport, setViewport] = useState<Viewport>({ zoom: 1, centerX: 12, centerY: 8, mapKey: "", fit: false });
  const [effectiveZoom, setEffectiveZoom] = useState(1);
  const [panning, setPanning] = useState(false);
  const [editingSharedFog, setEditingSharedFog] = useState(false);
  const [sharedFogPreview, setSharedFogPreview] = useState<MapPoint[] | null>(null);
  const [selectedSharedFogVertex, setSelectedSharedFogVertex] = useState<number | null>(null);
  const [keyboardCursor, setKeyboardCursor] = useState<MapPoint | null>(null);
  const [keyboardMove, setKeyboardMove] = useState<KeyboardTokenMove | null>(null);
  const [keyboardDrawStart, setKeyboardDrawStart] = useState<MapPoint | null>(null);
  const [keyboardFogEditing, setKeyboardFogEditing] = useState(false);
  const [keyboardStatus, setKeyboardStatus] = useState("");
  const dragGestureRef = useRef<TokenDragGesture | SpellShapeGesture | null>(null);
  const panGestureRef = useRef<PanGesture | null>(null);
  const annotationStartRef = useRef<{ pointerId: number; point: MapPoint } | null>(null);
  const fogVertexGestureRef = useRef<FogVertexGesture | null>(null);
  const safariZoomGestureRef = useRef<SafariZoomGesture | null>(null);
  const touchPointersRef = useRef(new Map<number, TouchPoint>());
  const touchZoomGestureRef = useRef<TouchZoomGesture | null>(null);
  const suppressTouchUntilReleaseRef = useRef(false);
  const viewportRef = useRef(viewport);
  const stateRef = useRef(state);
  const editableSpell = movementEnabled && annotationMode === "move" && !editingSharedFog && !armedCreatureId && !armedSpellId
    ? state?.tokens.find((token) => token.id === selectedTokenId && token.kind === SPELL_EFFECT_KIND &&
      token.controlledByViewer && !isTokenPendingCreation(token.id) && canMoveToken(token))
    : undefined;
  const editableShape = spellEffectByArt(editableSpell?.artAsset ?? null)?.shape;

  const clearKeyboardInteraction = useCallback(() => {
    setKeyboardCursor(null);
    setKeyboardMove(null);
    setKeyboardDrawStart(null);
    setKeyboardFogEditing(false);
    setKeyboardStatus("");
    setPreview(null);
    setDragOrigin(null);
    setDragging(false);
  }, []);

  useEffect(() => {
    const onPointerInput = () => clearKeyboardInteraction();
    document.addEventListener("pointerdown", onPointerInput, true);
    return () => document.removeEventListener("pointerdown", onPointerInput, true);
  }, [clearKeyboardInteraction]);

  const adjustDragAltitude = useCallback((direction: number) => {
    const gesture = dragGestureRef.current;
    if (gesture?.kind !== "move" || !gesture.allowAltitude) return false;
    gesture.altitude = stepAltitude(gesture.altitude, direction);
    const nextPreview = { tokenId: gesture.tokenId, ...gesture.latest, altitude: gesture.altitude };
    setPreview(nextPreview);
    onPreviewChange?.(nextPreview);
    return true;
  }, [onPreviewChange]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const gesture = dragGestureRef.current;
      if (event.key === "Escape" && gesture && gesture.kind !== "move") {
        dragGestureRef.current = null;
        setPreview(null);
        setDragging(false);
        onPreviewChange?.(null, { committed: false, tokenId: gesture.tokenId });
        const canvas = canvasRef.current;
        if (canvas?.hasPointerCapture(gesture.pointerId)) canvas.releasePointerCapture(gesture.pointerId);
        event.preventDefault();
        return;
      }
      if (event.key !== "PageUp" && event.key !== "PageDown") return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || target?.matches("input, textarea, select")) return;
      if (!adjustDragAltitude(event.key === "PageUp" ? 1 : -1)) return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [adjustDragAltitude, canvasRef, onPreviewChange]);

  const updateEffectiveZoom = useCallback(() => {
    const canvas = canvasRef.current;
    const currentState = stateRef.current;
    if (!canvas || !currentState) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const next = viewportGeometry(viewportRef.current, currentState, rect.width, rect.height).zoom;
    setEffectiveZoom((current) => Math.abs(current - next) < 0.0001 ? current : next);
  }, [canvasRef]);

  useEffect(() => {
    viewportRef.current = viewport;
    stateRef.current = state;
    updateEffectiveZoom();
  }, [state, updateEffectiveZoom, viewport]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;
    let frameId = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(updateEffectiveZoom);
    });
    observer.observe(canvas.parentElement ?? canvas);
    return () => { observer.disconnect(); window.cancelAnimationFrame(frameId); };
  }, [canvasRef, updateEffectiveZoom]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !state) return;

    const startGesture = (rawEvent: Event) => {
      const event = rawEvent as SafariGestureEvent;
      event.preventDefault();
      if (touchZoomGestureRef.current || dragGestureRef.current && dragGestureRef.current.kind !== "move") return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const geometry = viewportGeometry(viewportRef.current, state, rect.width, rect.height);
      safariZoomGestureRef.current = {
        viewport: viewportRef.current,
        zoom: geometry.zoom,
        width: rect.width,
        height: rect.height,
        focusX: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
        focusY: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
      };
    };

    const updateGesture = (rawEvent: Event) => {
      const event = rawEvent as SafariGestureEvent;
      const gesture = safariZoomGestureRef.current;
      if (!gesture || !Number.isFinite(event.scale) || event.scale <= 0) return;
      event.preventDefault();
      setViewport(zoomViewportAt(
        gesture.viewport,
        state,
        gesture.width,
        gesture.height,
        gesture.zoom * event.scale,
        gesture.focusX,
        gesture.focusY,
      ));
    };

    const endGesture = (event: Event) => {
      if (!safariZoomGestureRef.current) return;
      event.preventDefault();
      safariZoomGestureRef.current = null;
    };

    canvas.addEventListener("gesturestart", startGesture, { passive: false });
    canvas.addEventListener("gesturechange", updateGesture, { passive: false });
    canvas.addEventListener("gestureend", endGesture, { passive: false });
    return () => {
      canvas.removeEventListener("gesturestart", startGesture);
      canvas.removeEventListener("gesturechange", updateGesture);
      canvas.removeEventListener("gestureend", endGesture);
      safariZoomGestureRef.current = null;
    };
  }, [canvasRef, state]);

  const paletteCreature = (id: string | null) => creatures.find((creature) => creature.id === id) ?? null;

  const onPaletteDragStart = (event: ReactDragEvent<HTMLButtonElement>, creature: CreatureTemplate) => {
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData("application/x-creature-id", creature.id);
    onArmCreature(creature.id);
  };

  const onSpellDragStart = (event: ReactDragEvent<HTMLButtonElement>, spell: SpellEffectDefinition) => {
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData("application/x-spell-effect-id", spell.id);
    suppressNativeDragGhost(event.dataTransfer);
    onArmSpell(spell.id);
  };

  const onMapDragOver = (event: ReactDragEvent<HTMLCanvasElement>) => {
    if (!state || !participant || !movementEnabled || (participant.role === "player" && !playerCharacter)) return;
    const spell = spellEffectById(event.dataTransfer.getData("application/x-spell-effect-id") || armedSpellId);
    if (spell) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      const point = pointerToMap(event.currentTarget, state, viewport, event.clientX, event.clientY, tokenRadiusCells(spell.size));
      setSpellPlacementPreview({ spell, ...point });
      return;
    }
    const creature = paletteCreature(event.dataTransfer.getData("application/x-creature-id") || armedCreatureId);
    if (!creature) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    const point = pointerToMap(event.currentTarget, state, viewport, event.clientX, event.clientY, tokenRadiusCells(creature.size));
    setPlacementPreview({ creature, ...point });
  };

  const onCanvasContextMenu = (event: ReactMouseEvent<HTMLCanvasElement>) => {
    if (!state || !participant) return;
    const point = pointerToMap(event.currentTarget, state, viewport, event.clientX, event.clientY, null);
    const rect = event.currentTarget.getBoundingClientRect();
    const geometry = viewportGeometry(viewport, state, rect.width, rect.height);
    const target = [...state.tokens].reverse().find((token) => {
      if (token.kind === SPELL_EFFECT_KIND || isTokenPendingCreation(token.id)) return false;
      const radius = geometry.cellSize * tokenRadiusCells(token.size);
      return Math.hypot((point.x - token.x) * geometry.cellSize, (point.y - token.y) * geometry.cellSize) <= radius;
    });
    if (!target || !onAttackTarget(target.id, {
      x: Math.max(8, Math.min(rect.width - 16, event.clientX - rect.left)),
      y: Math.max(8, Math.min(rect.height - 16, event.clientY - rect.top)),
    })) return;
    event.preventDefault();
  };

  const onMapDrop = (event: ReactDragEvent<HTMLCanvasElement>) => {
    if (!state || !participant || !movementEnabled || (participant.role === "player" && !playerCharacter)) return;
    const spell = spellEffectById(event.dataTransfer.getData("application/x-spell-effect-id") || armedSpellId);
    if (spell) {
      event.preventDefault();
      const point = pointerToMap(event.currentTarget, state, viewport, event.clientX, event.clientY, tokenRadiusCells(spell.size));
      setSpellPlacementPreview(null);
      void onPlaceSpellEffect(spell, point);
      return;
    }
    const creature = paletteCreature(event.dataTransfer.getData("application/x-creature-id") || armedCreatureId);
    if (!creature) return;
    event.preventDefault();
    const point = pointerToMap(event.currentTarget, state, viewport, event.clientX, event.clientY, tokenRadiusCells(creature.size));
    setPlacementPreview(null);
    void onPlaceCreature(creature, point);
  };

  const eraseAnnotationAtPoint = (canvas: HTMLCanvasElement, point: MapPoint) => {
    if (!state) return;
    const rect = canvas.getBoundingClientRect();
    const cellPixels = viewportGeometry(viewport, state, rect.width, rect.height).cellSize;
    const annotation = drawingAtPoint(state.annotations, point, 10 / Math.max(1, cellPixels));
    if (!annotation) {
      setNotice("Click closer to a drawn line.");
      return;
    }
    onRemoveAnnotation(annotation);
  };

  const onCanvasPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!state || !participant || event.button !== 0) return;
    if (event.pointerType === "touch") {
      clearKeyboardInteraction();
      touchPointersRef.current.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
      if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
      const pointers = [...touchPointersRef.current.entries()];
      if (pointers.length >= 2) {
        const [first, second] = pointers.slice(-2);
        const rect = event.currentTarget.getBoundingClientRect();
        const distance = Math.max(1, Math.hypot(second[1].clientX - first[1].clientX, second[1].clientY - first[1].clientY));
        const geometry = viewportGeometry(viewportRef.current, state, rect.width, rect.height);
        touchZoomGestureRef.current = {
          pointerIds: [first[0], second[0]],
          viewport: viewportRef.current,
          zoom: geometry.zoom,
          width: rect.width,
          height: rect.height,
          distance,
          focusX: Math.max(0, Math.min(1, ((first[1].clientX + second[1].clientX) / 2 - rect.left) / rect.width)),
          focusY: Math.max(0, Math.min(1, ((first[1].clientY + second[1].clientY) / 2 - rect.top) / rect.height)),
        };
        suppressTouchUntilReleaseRef.current = true;
        dragGestureRef.current = null;
        panGestureRef.current = null;
        annotationStartRef.current = null;
        fogVertexGestureRef.current = null;
        setPreview(null);
        setDragOrigin(null);
        setDragging(false);
        setPanning(false);
        setSharedFogPreview(state.encounter.mapPackage?.fog.sharedPolygon ?? null);
        event.preventDefault();
        return;
      }
    }
    const point = pointerToMap(event.currentTarget, state, viewport, event.clientX, event.clientY, null);
    const rect = event.currentTarget.getBoundingClientRect();
    const geometry = viewportGeometry(viewport, state, rect.width, rect.height);
    if (editingSharedFog && participant.role === "dm" && state.encounter.mapPackage?.fog.mode === "shared") {
      const polygon = sharedFogPreview ?? state.encounter.mapPackage.fog.sharedPolygon;
      const fogPoint = pointerToMap(event.currentTarget, state, viewport, event.clientX, event.clientY, 0);
      const vertexIndex = polygon.findIndex((vertex) => Math.hypot((fogPoint.x - vertex.x) * geometry.cellSize, (fogPoint.y - vertex.y) * geometry.cellSize) <= 13);
      event.preventDefault();
      if (vertexIndex < 0) { setNotice("Drag one of the shared-fog corner handles."); return; }
      setSelectedSharedFogVertex(vertexIndex);
      event.currentTarget.setPointerCapture(event.pointerId);
      fogVertexGestureRef.current = { pointerId: event.pointerId, vertexIndex, polygon: polygon.map((vertex) => ({ ...vertex })) };
      setSharedFogPreview(polygon.map((vertex) => ({ ...vertex })));
      return;
    }
    const hitMapNote = participant.role === "dm"
      ? [...(state.encounter.mapPackage?.notes ?? [])].reverse().find((note) => {
          const deltaX = (point.x - note.x) * geometry.cellSize;
          const deltaY = (point.y - note.y) * geometry.cellSize;
          return Math.hypot(deltaX, deltaY) <= Math.max(12, geometry.cellSize * 0.32);
        }) ?? null
      : null;
    const hitTokens = [...state.tokens].reverse().filter((token) => {
      if (isTokenPendingCreation(token.id)) return false;
      const deltaX = (point.x - token.x) * geometry.cellSize;
      const deltaY = (point.y - token.y) * geometry.cellSize;
      const radius = geometry.cellSize * tokenRadiusCells(token.size);
      const distance = Math.hypot(deltaX, deltaY);
      const spell = token.kind === SPELL_EFFECT_KIND ? spellEffectByArt(token.artAsset) : null;
      if (spell?.shape === "cone") {
        return pointInSpellCone(token.spellCone ?? DEFAULT_SPELL_CONE, state.grid.feetPerCell, point.x - token.x, point.y - token.y);
      }
      if (spell?.id === "magic-circle") {
        const outerRadius = radius * 1.25;
        return distance >= outerRadius * 0.72 && distance <= outerRadius * 1.08;
      }
      if (spell?.shape === "square") {
        const halfSize = spellAreaHalfExtent(token.size) * geometry.cellSize;
        return Math.abs(deltaX) <= halfSize && Math.abs(deltaY) <= halfSize;
      }
      if (spell?.shape === "circle") return distance <= spellAreaHalfExtent(token.size) * geometry.cellSize;
      return distance <= radius;
    });
    const hitToken = hitTokens.find((token) => token.kind !== SPELL_EFFECT_KIND) ?? hitTokens[0];
    if (annotationMode === "move" && hitMapNote) {
      event.preventDefault();
      onSelectMapNote(hitMapNote.id);
      return;
    }
    if (!movementEnabled) {
      if (hitToken) {
        event.preventDefault();
        onSelectToken(hitToken.id);
      }
      return;
    }
    const armedCreature = participant.role === "dm" || playerCharacter ? paletteCreature(armedCreatureId) : null;
    if (armedCreature) {
      event.preventDefault();
      const placementPoint = pointerToMap(event.currentTarget, state, viewport, event.clientX, event.clientY, tokenRadiusCells(armedCreature.size));
      void onPlaceCreature(armedCreature, placementPoint);
      return;
    }
    const armedSpell = participant.role === "dm" || playerCharacter ? spellEffectById(armedSpellId) : null;
    if (armedSpell) {
      event.preventDefault();
      const placementPoint = pointerToMap(event.currentTarget, state, viewport, event.clientX, event.clientY, tokenRadiusCells(armedSpell.size));
      void onPlaceSpellEffect(armedSpell, placementPoint);
      return;
    }
    if (annotationMode !== "move") {
      event.preventDefault();
      if (annotationMode === "erase") {
        eraseAnnotationAtPoint(event.currentTarget, point);
        return;
      }
      event.currentTarget.setPointerCapture(event.pointerId);
      if (annotationMode === "drawing") annotationStartRef.current = { pointerId: event.pointerId, point };
      else void onAddAnnotation(annotationMode, point);
      return;
    }
    if (editableSpell && editableShape && !dragGestureRef.current) {
      const origin = { x: editableSpell.x, y: editableSpell.y };
      const startVector = { x: point.x - origin.x, y: point.y - origin.y };
      const hitRadius = (SPELL_CONE_HANDLE_RADIUS_PX + (event.pointerType === "touch" ? 8 : 3)) / geometry.cellSize;
      const creatureHit = Boolean(hitToken && hitToken.kind !== SPELL_EFFECT_KIND);
      const base = { pointerId: event.pointerId, tokenId: editableSpell.id, origin, altitude: editableSpell.altitude, startVector };
      let gesture: SpellShapeGesture | null = null;
      if (editableShape === "cone") {
        const cone = editableSpell.spellCone ?? DEFAULT_SPELL_CONE;
        const edit = coneEditAtPoint(cone, state.grid.feetPerCell, startVector, hitRadius, creatureHit);
        if (edit) gesture = { ...base, kind: "cone", cone, edit };
      } else if (!creatureHit) {
        const handle = spellAreaResizeOffset(editableShape, editableSpell.size);
        const distance = Math.hypot(startVector.x - handle.x, startVector.y - handle.y);
        if (distance <= hitRadius && distance < Math.hypot(startVector.x, startVector.y)) {
          gesture = { ...base, kind: "area", shape: editableShape, size: editableSpell.size };
        }
      }
      if (gesture) {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        dragGestureRef.current = gesture;
        setDragging(true);
        return;
      }
    }
    if (hitToken && !dragGestureRef.current) {
      event.preventDefault();
      onSelectToken(hitToken.id);
      if (!canMoveToken(hitToken)) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const gesture: TokenDragGesture = {
        kind: "move",
        pointerId: event.pointerId,
        tokenId: hitToken.id,
        origin: { x: hitToken.x, y: hitToken.y },
        latest: { x: hitToken.x, y: hitToken.y },
        grabOffset: { x: point.x - hitToken.x, y: point.y - hitToken.y },
        altitude: hitToken.altitude,
        allowAltitude: hitToken.kind !== SPELL_EFFECT_KIND,
      };
      dragGestureRef.current = gesture;
      setDragging(true);
      setPreview({ tokenId: hitToken.id, x: hitToken.x, y: hitToken.y, altitude: hitToken.altitude });
      setDragOrigin(hitToken.kind === SPELL_EFFECT_KIND
        ? null
        : state.encounter.status === "active" ? hitToken.movementOrigin ?? gesture.origin : gesture.origin);
      return;
    }
    if (!panGestureRef.current) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      panGestureRef.current = {
        pointerId: event.pointerId,
        clientX: event.clientX,
        clientY: event.clientY,
        viewport: {
          zoom: geometry.zoom,
          centerX: geometry.centerX,
          centerY: geometry.centerY,
          mapKey: geometry.mapKey,
          fit: false,
        },
      };
      setPanning(true);
    }
  };

  const dragPoint = (canvas: HTMLCanvasElement, gesture: TokenDragGesture, clientX: number, clientY: number) => {
    if (!state) return gesture.latest;
    const token = state.tokens.find((item) => item.id === gesture.tokenId);
    const radius = tokenRadiusCells(token?.size ?? "medium");
    const pointer = pointerToMap(canvas, state, viewport, clientX, clientY, radius);
    return clampMapPoint(state.grid, { x: pointer.x - gesture.grabOffset.x, y: pointer.y - gesture.grabOffset.y }, radius);
  };

  const spellShapePreview = (gesture: SpellShapeGesture, event: ReactPointerEvent<HTMLCanvasElement>): TokenPreview | null => {
    if (!state) return null;
    const point = pointerToMap(event.currentTarget, state, viewport, event.clientX, event.clientY, null);
    const vector = { x: point.x - gesture.origin.x, y: point.y - gesture.origin.y };
    const delta = { x: vector.x - gesture.startVector.x, y: vector.y - gesture.startVector.y };
    const base = { tokenId: gesture.tokenId, ...gesture.origin, altitude: gesture.altitude };
    if (gesture.kind === "area") {
      const spellAreaSize = resizeSpellAreaFromDrag(gesture.shape, gesture.size, delta);
      return { ...base, ...clampMapPoint(state.grid, gesture.origin, tokenRadiusCells(spellAreaSize)), spellAreaSize };
    }
    const { cone, edit } = gesture;
    if (edit.kind === "range") {
      const { direction } = spellConeGeometry(cone, state.grid.feetPerCell);
      const projection = delta.x * Math.cos(direction) + delta.y * Math.sin(direction);
      const range = Math.round(cone.rangeFeet + projection * state.grid.feetPerCell);
      return { ...base, spellConeRange: Math.max(5, Math.min(MAX_SPELL_CONE_RANGE_FEET, range)) };
    }
    if (Math.hypot(vector.x, vector.y) < 0.1) return null;
    return edit.kind === "spread"
      ? { ...base, spellConeAngle: resizeSpellConeAngle(cone, edit.side, gesture.startVector, vector) }
      : { ...base, spellConeDirection: rotateSpellConeDirection(cone.directionDegrees, gesture.startVector, vector) };
  };

  const onCanvasPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === "touch") {
      const point = touchPointersRef.current.get(event.pointerId);
      if (point) touchPointersRef.current.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
      const pinch = touchZoomGestureRef.current;
      if (pinch?.pointerIds.includes(event.pointerId) && state) {
        event.preventDefault();
        const first = touchPointersRef.current.get(pinch.pointerIds[0]);
        const second = touchPointersRef.current.get(pinch.pointerIds[1]);
        if (!first || !second) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const distance = Math.max(1, Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY));
        const currentFocusX = Math.max(0, Math.min(1, ((first.clientX + second.clientX) / 2 - rect.left) / pinch.width));
        const currentFocusY = Math.max(0, Math.min(1, ((first.clientY + second.clientY) / 2 - rect.top) / pinch.height));
        const zoomed = zoomViewportAt(
          pinch.viewport,
          state,
          pinch.width,
          pinch.height,
          pinch.zoom * distance / pinch.distance,
          pinch.focusX,
          pinch.focusY,
        );
        const geometry = viewportGeometry(zoomed, state, pinch.width, pinch.height);
        setViewport(clampViewport({
          ...zoomed,
          centerX: geometry.centerX - (currentFocusX - pinch.focusX) * geometry.visibleWidth,
          centerY: geometry.centerY - (currentFocusY - pinch.focusY) * geometry.visibleHeight,
        }, state, pinch.width, pinch.height));
        return;
      }
      if (suppressTouchUntilReleaseRef.current) {
        event.preventDefault();
        return;
      }
    }
    const fogGesture = fogVertexGestureRef.current;
    if (fogGesture?.pointerId === event.pointerId && state) {
      event.preventDefault();
      const point = pointerToMap(event.currentTarget, state, viewport, event.clientX, event.clientY, 0);
      fogGesture.polygon[fogGesture.vertexIndex] = clampMapPoint(state.grid, point, 0);
      setSharedFogPreview(fogGesture.polygon.map((vertex) => ({ ...vertex })));
      return;
    }
    const pan = panGestureRef.current;
    if (pan?.pointerId === event.pointerId && state) {
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      const geometry = viewportGeometry(pan.viewport, state, rect.width, rect.height);
      setViewport(clampViewport({
        ...pan.viewport,
        centerX: pan.viewport.centerX - (event.clientX - pan.clientX) / geometry.cellSize,
        centerY: pan.viewport.centerY - (event.clientY - pan.clientY) / geometry.cellSize,
      }, state, rect.width, rect.height));
      return;
    }
    const gesture = dragGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    if (gesture.kind !== "move") {
      const shapeNext = spellShapePreview(gesture, event);
      setPreview(shapeNext);
      if (shapeNext) onPreviewChange?.(shapeNext);
      return;
    }
    gesture.latest = dragPoint(event.currentTarget, gesture, event.clientX, event.clientY);
    const nextPreview = { tokenId: gesture.tokenId, ...gesture.latest, altitude: gesture.altitude };
    setPreview(nextPreview);
    onPreviewChange?.(nextPreview);
  };

  const onCanvasPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === "touch") {
      touchPointersRef.current.delete(event.pointerId);
      if (suppressTouchUntilReleaseRef.current) {
        event.preventDefault();
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        if (touchPointersRef.current.size < 2) touchZoomGestureRef.current = null;
        if (touchPointersRef.current.size === 0) suppressTouchUntilReleaseRef.current = false;
        return;
      }
    }
    const fogGesture = fogVertexGestureRef.current;
    if (fogGesture?.pointerId === event.pointerId) {
      event.preventDefault();
      fogVertexGestureRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      const polygon = fogGesture.polygon.map((vertex) => ({ ...vertex }));
      setSharedFogPreview(polygon);
      onUpdateSharedFog(polygon);
      return;
    }
    const pan = panGestureRef.current;
    if (pan?.pointerId === event.pointerId) {
      event.preventDefault();
      panGestureRef.current = null;
      setPanning(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      return;
    }
    const drawing = annotationStartRef.current;
    if (drawing?.pointerId === event.pointerId && state) {
      const end = pointerToMap(event.currentTarget, state, viewport, event.clientX, event.clientY);
      annotationStartRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      void onAddAnnotation("drawing", drawing.point, end);
      return;
    }
    const gesture = dragGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    if (gesture.kind !== "move") {
      const edit = spellShapePreview(gesture, event);
      dragGestureRef.current = null;
      setDragging(false);
      setPreview(null);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      let committedShape = false;
      if (edit && editableSpell?.id === gesture.tokenId) {
        const spell = spellEffectByArt(editableSpell.artAsset);
        if (gesture.kind === "area") {
          if (spell && edit.spellAreaSize !== undefined && edit.spellAreaSize !== gesture.size) {
            onResizeSpellEffect(editableSpell, spell, edit.spellAreaSize);
            committedShape = true;
          }
        } else {
          const cone = editableSpell.spellCone ?? DEFAULT_SPELL_CONE;
          if (edit.spellConeRange !== undefined && edit.spellConeRange !== gesture.cone.rangeFeet && edit.spellConeRange !== cone.rangeFeet) {
            onResizeSpellCone(editableSpell, edit.spellConeRange);
            committedShape = true;
          } else if (edit.spellConeDirection !== undefined && edit.spellConeDirection !== gesture.cone.directionDegrees && edit.spellConeDirection !== cone.directionDegrees) {
            onRotateSpellCone(editableSpell, edit.spellConeDirection);
            committedShape = true;
          } else if (edit.spellConeAngle !== undefined && edit.spellConeAngle !== gesture.cone.angleDegrees && edit.spellConeAngle !== cone.angleDegrees) {
            onSetSpellConeAngle(editableSpell, edit.spellConeAngle);
            committedShape = true;
          }
        }
      }
      onPreviewChange?.(null, { committed: committedShape, tokenId: gesture.tokenId });
      return;
    }
    gesture.latest = dragPoint(event.currentTarget, gesture, event.clientX, event.clientY);
    dragGestureRef.current = null;
    setPreview({ tokenId: gesture.tokenId, ...gesture.latest, altitude: gesture.altitude });
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const token = state?.tokens.find((item) => item.id === gesture.tokenId);
    if (Math.hypot(gesture.latest.x - gesture.origin.x, gesture.latest.y - gesture.origin.y) < 0.001 && gesture.altitude === token?.altitude) {
      setPreview(null);
      setDragOrigin(null);
      onPreviewChange?.(null, { committed: false, tokenId: gesture.tokenId });
      return;
    }
    onPreviewChange?.(null, { committed: true, tokenId: gesture.tokenId });
    void onMoveToken(gesture.tokenId, { ...gesture.latest, altitude: gesture.altitude });
    setPreview(null);
    setDragOrigin(null);
  };

  const onCanvasPointerCancel = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === "touch") {
      touchPointersRef.current.delete(event.pointerId);
      if (touchPointersRef.current.size < 2) touchZoomGestureRef.current = null;
      if (touchPointersRef.current.size === 0) suppressTouchUntilReleaseRef.current = false;
    }
    annotationStartRef.current = null;
    if (fogVertexGestureRef.current?.pointerId === event.pointerId) {
      fogVertexGestureRef.current = null;
      setSharedFogPreview(state?.encounter.mapPackage?.fog.sharedPolygon ?? null);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      return;
    }
    if (panGestureRef.current?.pointerId === event.pointerId) {
      panGestureRef.current = null;
      setPanning(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      return;
    }
    const gesture = dragGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    dragGestureRef.current = null;
    setPreview(null);
    setDragOrigin(null);
    setDragging(false);
    onPreviewChange?.(null, { committed: false, tokenId: gesture.tokenId });
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const onCanvasWheel = (event: ReactWheelEvent<HTMLCanvasElement>) => {
    if (!state) return;
    event.preventDefault();
    if (safariZoomGestureRef.current || touchZoomGestureRef.current) return;
    if (dragGestureRef.current) {
      adjustDragAltitude(-event.deltaY);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const focusX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const focusY = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    setViewport((current) => zoomViewportAt(
      current,
      state,
      rect.width,
      rect.height,
      viewportGeometry(current, state, rect.width, rect.height).zoom * Math.exp(-event.deltaY * 0.0015),
      focusX,
      focusY,
    ));
  };

  const changeZoom = (amount: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !state) return;
    const rect = canvas.getBoundingClientRect();
    setViewport((current) => {
      const geometry = viewportGeometry(current, state, rect.width, rect.height);
      return zoomViewportAt(current, state, rect.width, rect.height, geometry.zoom < 1 && amount > 0 ? 1 : geometry.zoom + amount);
    });
  };

  const centerViewport = (fit: boolean) => {
    if (!state) return;
    setViewport({
      zoom: 1,
      centerX: state.grid.width / 2,
      centerY: state.grid.height / 2,
      mapKey: `${state.encounter.mapPackage?.id ?? "empty"}:${state.grid.width}x${state.grid.height}`,
      fit,
    });
  };
  const fitViewport = () => centerViewport(true);
  const resetViewport = () => centerViewport(false);

  const toggleSharedFogEditing = () => {
    const next = !editingSharedFog;
    setEditingSharedFog(next);
    setSharedFogPreview(next ? state?.encounter.mapPackage?.fog.sharedPolygon ?? null : null);
    setSelectedSharedFogVertex(null);
    if (next) fitViewport();
  };

  const finishSharedFogEditing = () => {
    setEditingSharedFog(false);
    setSharedFogPreview(null);
    setSelectedSharedFogVertex(null);
  };

  const addSharedFogPoint = () => {
    const polygon = sharedFogPreview ?? state?.encounter.mapPackage?.fog.sharedPolygon;
    if (!polygon) return;
    const next = insertSharedFogPoint(polygon);
    setSharedFogPreview(next);
    setSelectedSharedFogVertex(null);
    onUpdateSharedFog(next);
  };

  const removeSharedFogPoint = () => {
    const polygon = sharedFogPreview ?? state?.encounter.mapPackage?.fog.sharedPolygon;
    if (!polygon || selectedSharedFogVertex === null || polygon.length <= 3) return;
    const next = polygon.filter((_, index) => index !== selectedSharedFogVertex);
    setSharedFogPreview(next);
    setSelectedSharedFogVertex(null);
    onUpdateSharedFog(next);
  };

  const resolvedKeyboardCursor = () => {
    if (!state) return { x: 0, y: 0 };
    const selected = state.tokens.find((token) => token.id === selectedTokenId);
    return keyboardCursor ?? (selected
      ? { x: selected.x, y: selected.y }
      : { x: Math.floor(state.grid.width / 2) + 0.5, y: Math.floor(state.grid.height / 2) + 0.5 });
  };

  const tokenAtKeyboardCursor = (point: MapPoint) => {
    if (!state) return null;
    let best: SharedToken | null = null;
    let bestDistance = Infinity;
    for (const token of state.tokens) {
      if (isTokenPendingCreation(token.id)) continue;
      const dx = point.x - token.x;
      const dy = point.y - token.y;
      const distance = Math.hypot(dx, dy);
      const bestIsSpell = best?.kind === SPELL_EFFECT_KIND;
      const tokenIsSpell = token.kind === SPELL_EFFECT_KIND;
      const isCone = tokenIsSpell && spellEffectByArt(token.artAsset)?.shape === "cone";
      const hitsCone = isCone && pointInSpellCone(token.spellCone ?? DEFAULT_SPELL_CONE, state.grid.feetPerCell, dx, dy);
      if (!hitsCone && distance > tokenRadiusCells(token.size) + 0.25) continue;
      if (distance > bestDistance || (distance === bestDistance && best && !bestIsSpell && tokenIsSpell)) continue;
      if (distance === bestDistance && best && bestIsSpell === tokenIsSpell && token.id.localeCompare(best.id) >= 0) continue;
      best = token;
      bestDistance = distance;
    }
    return best;
  };

  const paintKeyboardCursor = (point: MapPoint) => {
    setKeyboardCursor(point);
    const creature = participant?.role === "dm" || playerCharacter ? paletteCreature(armedCreatureId) : null;
    const spell = participant?.role === "dm" || playerCharacter ? spellEffectById(armedSpellId) : null;
    if (creature) setPlacementPreview({ creature, ...clampMapPoint(state!.grid, point, tokenRadiusCells(creature.size)) });
    else setPlacementPreview(null);
    if (spell) setSpellPlacementPreview({ spell, ...clampMapPoint(state!.grid, point, tokenRadiusCells(spell.size)) });
    else setSpellPlacementPreview(null);
  };

  const onCanvasFocus = () => {
    if (!state) return;
    setKeyboardStatus("Map focused. Use an arrow key or another map shortcut to activate keyboard navigation.");
  };

  const onCanvasKeyDown = (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
    if (!state || !participant || event.metaKey || event.ctrlKey) return;
    if (event.key === "Escape" && dragGestureRef.current && dragGestureRef.current.kind !== "move") return;
    const intent = spatialKeyboardIntent(event);
    if (!intent) return;
    const currentPoint = resolvedKeyboardCursor();
    if (!keyboardCursor) setKeyboardCursor(currentPoint);

    if (intent.kind === "move") {
      event.preventDefault();
      if (keyboardMove) {
        const token = state.tokens.find((item) => item.id === keyboardMove.tokenId);
        const latest = moveSpatialPoint(keyboardMove.latest, intent, state.grid, tokenRadiusCells(token?.size ?? "medium"));
        const next = { ...keyboardMove, latest };
        setKeyboardMove(next);
        setKeyboardCursor(latest);
        const nextPreview = { tokenId: next.tokenId, ...latest, altitude: next.altitude };
        setPreview(nextPreview);
        onPreviewChange?.(nextPreview);
        setKeyboardStatus(`${token?.name ?? "Token"} preview at ${spatialCoordinateAnnouncement(latest, state.grid.feetPerCell)}, altitude ${next.altitude} feet. Press Enter or Space to submit; Escape cancels.`);
        return;
      }
      if (keyboardFogEditing && selectedSharedFogVertex !== null) {
        const polygon = (sharedFogPreview ?? state.encounter.mapPackage?.fog.sharedPolygon ?? []).map((point) => ({ ...point }));
        if (!polygon[selectedSharedFogVertex]) return;
        const latest = moveSpatialPoint(polygon[selectedSharedFogVertex], intent, state.grid);
        polygon[selectedSharedFogVertex] = latest;
        setSharedFogPreview(polygon);
        setKeyboardCursor(latest);
        setKeyboardStatus(`Fog corner ${selectedSharedFogVertex + 1} preview at ${spatialCoordinateAnnouncement(latest, state.grid.feetPerCell)}. Press Enter to submit; Escape cancels.`);
        return;
      }
      const next = moveSpatialPoint(currentPoint, intent, state.grid);
      paintKeyboardCursor(next);
      setKeyboardStatus(`Map cursor at ${spatialCoordinateAnnouncement(next, state.grid.feetPerCell)}.`);
      return;
    }

    if (intent.kind === "pan") {
      event.preventDefault();
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      setViewport((current) => clampViewport({
        ...current,
        fit: false,
        centerX: current.centerX + intent.dx * intent.step,
        centerY: current.centerY + intent.dy * intent.step,
      }, state, rect.width, rect.height));
      setKeyboardStatus(`Map view panned ${intent.dx < 0 ? "west" : intent.dx > 0 ? "east" : intent.dy < 0 ? "north" : "south"}.`);
      return;
    }

    if (intent.kind === "zoom") {
      event.preventDefault();
      changeZoom(intent.direction * 0.25);
      setKeyboardStatus(intent.direction > 0 ? "Map zoomed in." : "Map zoomed out.");
      return;
    }

    if (intent.kind === "altitude") {
      if (!keyboardMove?.allowAltitude) return;
      event.preventDefault();
      const altitude = stepAltitude(keyboardMove.altitude, intent.direction);
      const next = { ...keyboardMove, altitude };
      setKeyboardMove(next);
      const nextPreview = { tokenId: next.tokenId, ...next.latest, altitude };
      setPreview(nextPreview);
      onPreviewChange?.(nextPreview);
      setKeyboardStatus(`Altitude ${altitude} feet. Press Enter or Space to submit; Escape cancels.`);
      return;
    }

    if (intent.kind === "cancel") {
      if (!keyboardMove && !keyboardDrawStart && !keyboardFogEditing) return;
      event.preventDefault();
      if (keyboardMove) onPreviewChange?.(null, { committed: false, tokenId: keyboardMove.tokenId });
      setKeyboardMove(null);
      setKeyboardDrawStart(null);
      setKeyboardFogEditing(false);
      setSharedFogPreview(editingSharedFog ? state.encounter.mapPackage?.fog.sharedPolygon ?? null : null);
      setPreview(null);
      setDragging(false);
      setDragOrigin(null);
      paintKeyboardCursor(currentPoint);
      setKeyboardStatus("Keyboard action cancelled. Shared state was not changed.");
      return;
    }

    if (keyboardMove && (intent.kind === "grab" || intent.kind === "activate")) {
      event.preventDefault();
      onPreviewChange?.(null, { committed: true, tokenId: keyboardMove.tokenId });
      void onMoveToken(keyboardMove.tokenId, { ...keyboardMove.latest, altitude: keyboardMove.altitude });
      setKeyboardMove(null);
      setPreview(null);
      setDragging(false);
      setDragOrigin(null);
      setKeyboardStatus("Move submitted. The map will announce its authoritative result.");
      return;
    }

    if (intent.kind === "grab") {
      event.preventDefault();
      if (!movementEnabled) { setKeyboardStatus("Movement is unavailable, but Enter still inspects a token at the cursor."); return; }
      const token = tokenAtKeyboardCursor(currentPoint);
      if (!token) { setKeyboardStatus("No token is at the keyboard cursor."); return; }
      onSelectToken(token.id);
      if (!canMoveToken(token)) { setKeyboardStatus(`${token.name} selected for inspection. You cannot move this token.`); return; }
      const next: KeyboardTokenMove = {
        tokenId: token.id,
        origin: { x: token.x, y: token.y },
        latest: { x: token.x, y: token.y },
        altitude: token.altitude,
        allowAltitude: token.kind !== SPELL_EFFECT_KIND,
      };
      setKeyboardMove(next);
      setKeyboardCursor(next.latest);
      setDragging(true);
      setPreview({ tokenId: token.id, ...next.latest, altitude: token.altitude });
      setDragOrigin(token.kind === SPELL_EFFECT_KIND ? null : state.encounter.status === "active" ? token.movementOrigin ?? next.origin : next.origin);
      setKeyboardStatus(`${token.name} grabbed. Arrow keys move; Shift plus arrows moves five cells; Page Up and Page Down change altitude; Enter or Space submits; Escape cancels.`);
      return;
    }

    if (intent.kind === "delete") {
      if (editingSharedFog && selectedSharedFogVertex !== null) {
        event.preventDefault();
        removeSharedFogPoint();
        setKeyboardStatus("Selected fog corner removed.");
      } else if (annotationMode === "erase" && movementEnabled) {
        event.preventDefault();
        eraseAnnotationAtPoint(event.currentTarget, currentPoint);
      }
      return;
    }

    if (intent.kind !== "activate") return;
    event.preventDefault();
    if (editingSharedFog && participant.role === "dm" && state.encounter.mapPackage?.fog.mode === "shared") {
      const polygon = sharedFogPreview ?? state.encounter.mapPackage.fog.sharedPolygon;
      if (keyboardFogEditing && selectedSharedFogVertex !== null) {
        onUpdateSharedFog(polygon.map((point) => ({ ...point })));
        setKeyboardFogEditing(false);
        setKeyboardStatus(`Fog corner ${selectedSharedFogVertex + 1} submitted.`);
        return;
      }
      const nearest = nearestSpatialItem(currentPoint, polygon.map((point, index) => ({ ...point, id: String(index) })), 1.25);
      if (!nearest) { setKeyboardStatus("No shared-fog corner is near the keyboard cursor."); return; }
      const index = Number(nearest.id);
      setSelectedSharedFogVertex(index);
      setKeyboardFogEditing(true);
      setKeyboardCursor(polygon[index]);
      setKeyboardStatus(`Fog corner ${index + 1} selected. Arrow keys move it; Enter submits; Escape cancels.`);
      return;
    }
    if (!movementEnabled) {
      const token = tokenAtKeyboardCursor(currentPoint);
      if (token) { onSelectToken(token.id); setKeyboardStatus(`${token.name} selected for inspection. Movement remains unavailable.`); }
      else setKeyboardStatus("Movement and map actions are unavailable at this time.");
      return;
    }
    const creature = participant.role === "dm" || playerCharacter ? paletteCreature(armedCreatureId) : null;
    if (creature) {
      const point = clampMapPoint(state.grid, currentPoint, tokenRadiusCells(creature.size));
      void onPlaceCreature(creature, point);
      setKeyboardStatus(`${creature.name} placement submitted at ${spatialCoordinateAnnouncement(point, state.grid.feetPerCell)}.`);
      return;
    }
    const spell = participant.role === "dm" || playerCharacter ? spellEffectById(armedSpellId) : null;
    if (spell) {
      const point = clampMapPoint(state.grid, currentPoint, tokenRadiusCells(spell.size));
      void onPlaceSpellEffect(spell, point);
      setKeyboardStatus(`${spell.name} placement submitted at ${spatialCoordinateAnnouncement(point, state.grid.feetPerCell)}.`);
      return;
    }
    if (annotationMode === "erase") {
      eraseAnnotationAtPoint(event.currentTarget, currentPoint);
      return;
    }
    if (annotationMode === "drawing") {
      if (!keyboardDrawStart) {
        setKeyboardDrawStart(currentPoint);
        setKeyboardStatus(`Line start set at ${spatialCoordinateAnnouncement(currentPoint, state.grid.feetPerCell)}. Move the cursor and press Enter to share the line; Escape cancels.`);
      } else {
        void onAddAnnotation("drawing", keyboardDrawStart, currentPoint);
        setKeyboardDrawStart(null);
        setKeyboardStatus("Tactical line submitted. The drawing tool remains active.");
      }
      return;
    }
    if (annotationMode !== "move") {
      void onAddAnnotation(annotationMode, currentPoint);
      setKeyboardStatus(`${annotationMode === "ping" ? "Ping" : "Spotlight"} submitted. The tool remains active.`);
      return;
    }
    const token = tokenAtKeyboardCursor(currentPoint);
    if (token) {
      onSelectToken(token.id);
      setKeyboardStatus(`${token.name} selected for inspection. Press Space to grab it when movement is allowed.`);
      return;
    }
    const note = participant.role === "dm"
      ? nearestSpatialItem(currentPoint, state.encounter.mapPackage?.notes ?? [], 0.75)
      : null;
    if (note) {
      onSelectMapNote(note.id);
      setKeyboardStatus(`DM note selected at ${spatialCoordinateAnnouncement(note, state.grid.feetPerCell)}.`);
      return;
    }
    setKeyboardStatus(`No interactive object is at ${spatialCoordinateAnnouncement(currentPoint, state.grid.feetPerCell)}.`);
  };

  return {
    canvasRef,
    preview,
    spellHandlesTokenId: editableShape ? editableSpell?.id ?? null : null,
    dragOrigin,
    dragging,
    placementPreview,
    spellPlacementPreview,
    viewport,
    effectiveZoom,
    panning,
    editingSharedFog,
    sharedFogPreview,
    selectedSharedFogVertex,
    keyboardCursor,
    keyboardStatus,
    onPaletteDragStart,
    onSpellDragStart,
    onMapDragOver,
    onMapDrop,
    onMapDragLeave: () => { setPlacementPreview(null); setSpellPlacementPreview(null); },
    onCanvasPointerDown,
    onCanvasPointerMove,
    onCanvasPointerUp,
    onCanvasPointerCancel,
    onCanvasLostPointerCapture: (event: ReactPointerEvent<HTMLCanvasElement>) => {
      if (dragGestureRef.current && dragGestureRef.current.kind !== "move") onCanvasPointerCancel(event);
    },
    onCanvasWheel,
    onCanvasContextMenu,
    onCanvasFocus,
    onCanvasKeyDown,
    changeZoom,
    fitViewport,
    resetViewport,
    toggleSharedFogEditing,
    finishSharedFogEditing,
    addSharedFogPoint,
    removeSharedFogPoint,
    clearCreaturePlacementPreview: () => setPlacementPreview(null),
    clearSpellPlacementPreview: () => setSpellPlacementPreview(null),
  };
}
