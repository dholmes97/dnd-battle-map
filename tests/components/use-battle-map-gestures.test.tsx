import { createToken, participant } from "../fixtures/encounter";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useBattleMapGestures } from "@/app/use-battle-map-gestures";
import { viewportGeometry } from "@/shared/battle-map-geometry";
import type { EncounterState, MapPoint, SharedToken } from "@/shared/contracts";
import { DEFAULT_SPELL_CONE, SPELL_CONE_ART, SPELL_EFFECT_KIND, spellAreaResizeOffset, spellConeGeometry, spellConeSpreadHandles, spellEffectById } from "@/shared/spell-effects";

const token = createToken({ x: 5, y: 5 });

const state = {
  encounter: {
    status: "active",
    mapPackage: {
      id: "map-1",
      notes: [],
      fog: {
        mode: "shared",
        sharedPolygon: [
          { x: 0, y: 0 }, { x: 12, y: 0 }, { x: 24, y: 0 }, { x: 24, y: 8 },
          { x: 24, y: 16 }, { x: 12, y: 16 }, { x: 0, y: 16 }, { x: 0, y: 8 },
        ],
      },
    },
  },
  grid: { width: 24, height: 16, feetPerCell: 5 },
  tokens: [token],
  annotations: [],
} as unknown as EncounterState;

function renderGestures(overrides: Partial<Parameters<typeof useBattleMapGestures>[0]> = {}) {
  const canvasRef = { current: null as HTMLCanvasElement | null };
  const onSelectToken = vi.fn();
  const onUpdateSharedFog = vi.fn();
  const inputs: Parameters<typeof useBattleMapGestures>[0] = {
    canvasRef,
    state,
    participant,
    movementEnabled: true,
    annotationMode: "move",
    creatures: [],
    armedCreatureId: null,
    armedSpellId: null,
    playerCharacter: token,
    selectedTokenId: null,
    canMoveToken: () => false,
    isTokenPendingCreation: () => false,
    setNotice: vi.fn(),
    onSelectToken,
    onSelectMapNote: vi.fn(),
    onArmCreature: vi.fn(),
    onArmSpell: vi.fn(),
    onPlaceCreature: vi.fn(),
    onPlaceSpellEffect: vi.fn(),
    onMoveToken: vi.fn(),
    onRotateSpellCone: vi.fn(),
    onResizeSpellCone: vi.fn(),
    onSetSpellConeAngle: vi.fn(),
    onResizeSpellEffect: vi.fn(),
    onAddAnnotation: vi.fn(),
    onRemoveAnnotation: vi.fn(),
    onUpdateSharedFog,
    onAttackTarget: vi.fn(() => false),
    ...overrides,
  };
  return { ...renderHook(() => useBattleMapGestures(inputs)), onSelectToken, onUpdateSharedFog };
}

function pointerDownAtToken(
  viewport: ReturnType<typeof renderGestures>["result"]["current"]["viewport"],
  currentState: EncounterState,
  target: MapPoint,
  pointerId = 1,
) {
  const rect = { left: 0, top: 0, width: 1200, height: 800 } as DOMRect;
  const canvas = {
    getBoundingClientRect: () => rect,
    setPointerCapture: vi.fn(),
    hasPointerCapture: () => false,
    releasePointerCapture: vi.fn(),
  } as unknown as HTMLCanvasElement;
  const geometry = viewportGeometry(viewport, currentState, rect.width, rect.height);
  const event = {
    button: 0,
    pointerId,
    clientX: rect.left + geometry.offsetX + (target.x - geometry.panX) * geometry.cellSize,
    clientY: rect.top + geometry.offsetY + (target.y - geometry.panY) * geometry.cellSize,
    currentTarget: canvas,
    preventDefault: vi.fn(),
  } as unknown as React.PointerEvent<HTMLCanvasElement>;
  return { canvas, event };
}

function keyboardEvent(key: string, modifiers: Partial<React.KeyboardEvent<HTMLCanvasElement>> = {}) {
  const canvas = document.createElement("canvas");
  vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 1200, height: 800 } as DOMRect);
  return {
    key,
    currentTarget: canvas,
    preventDefault: vi.fn(),
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...modifiers,
  } as unknown as React.KeyboardEvent<HTMLCanvasElement>;
}

describe("useBattleMapGestures", () => {
  it("resizes from the cone front without changing its origin or direction", () => {
    const cone = { ...token, kind: SPELL_EFFECT_KIND, artAsset: SPELL_CONE_ART, spellCone: DEFAULT_SPELL_CONE };
    const coneState = { ...state, tokens: [cone] };
    const onResizeSpellCone = vi.fn();
    const onRotateSpellCone = vi.fn();
    const { result } = renderGestures({ state: coneState, selectedTokenId: cone.id,
      canMoveToken: () => true, onResizeSpellCone, onRotateSpellCone });
    const pointer = (x: number, y: number) => pointerDownAtToken(result.current.viewport, coneState, { x, y }).event;
    act(() => result.current.onCanvasPointerDown(pointer(11, 5)));
    act(() => result.current.onCanvasPointerMove(pointer(15, 5)));
    expect(result.current.preview).toEqual({ tokenId: cone.id, x: 5, y: 5, altitude: 0, spellConeRange: 50 });
    expect(onResizeSpellCone).not.toHaveBeenCalled();
    act(() => result.current.onCanvasPointerUp(pointer(15, 5)));
    expect(onResizeSpellCone).toHaveBeenCalledExactlyOnceWith(cone, 50);
    expect(onRotateSpellCone).not.toHaveBeenCalled();
  });

  it("rotates from a cone side edge while its distant corners are off screen", () => {
    const cone = { ...token, kind: SPELL_EFFECT_KIND, artAsset: SPELL_CONE_ART,
      spellCone: { ...DEFAULT_SPELL_CONE, rangeFeet: 120 } };
    const coneState = { ...state, tokens: [cone] };
    const onRotateSpellCone = vi.fn();
    const { result } = renderGestures({ state: coneState, selectedTokenId: cone.id,
      canMoveToken: () => true, onRotateSpellCone });
    const pointer = (x: number, y: number) => pointerDownAtToken(result.current.viewport, coneState, { x, y }).event;
    act(() => result.current.onCanvasPointerDown(pointer(7, 7)));
    act(() => result.current.onCanvasPointerUp(pointer(3, 7)));
    expect(onRotateSpellCone).toHaveBeenCalledExactlyOnceWith(cone, 180);
  });

  it.each([-1, 1])("rotates a cone around its tip from forward corner %s", (side) => {
    const cone = { ...token, kind: SPELL_EFFECT_KIND, artAsset: SPELL_CONE_ART, spellCone: DEFAULT_SPELL_CONE };
    const coneState = { ...state, tokens: [cone] };
    const onMoveToken = vi.fn();
    const onRotateSpellCone = vi.fn();
    const { result } = renderGestures({
      state: coneState, selectedTokenId: cone.id, canMoveToken: () => true, onMoveToken, onRotateSpellCone,
    });
    const corner = 6 / Math.sqrt(2);
    const { event: start } = pointerDownAtToken(result.current.viewport, coneState, { x: cone.x + corner, y: cone.y + side * corner });
    const { event: end } = pointerDownAtToken(result.current.viewport, coneState, { x: cone.x - side * corner, y: cone.y + corner });
    expect(result.current.spellHandlesTokenId).toBe(cone.id);
    act(() => result.current.onCanvasPointerDown(start));
    act(() => result.current.onCanvasPointerMove(end));
    expect(result.current.preview).toMatchObject({ tokenId: cone.id, x: cone.x, y: cone.y, spellConeDirection: 180 });
    expect(onRotateSpellCone).not.toHaveBeenCalled();
    act(() => result.current.onCanvasPointerUp(end));
    expect(onRotateSpellCone).toHaveBeenCalledExactlyOnceWith(cone, 180);
    expect(onMoveToken).not.toHaveBeenCalled();
    expect(result.current.preview).toBeNull();
  });

  it("previews spread from a diamond and submits just the angle on release", () => {
    const cone = { ...token, kind: SPELL_EFFECT_KIND, artAsset: SPELL_CONE_ART, spellCone: DEFAULT_SPELL_CONE };
    const coneState = { ...state, tokens: [cone] };
    const onSetSpellConeAngle = vi.fn();
    const onRotateSpellCone = vi.fn();
    const onResizeSpellCone = vi.fn();
    const { result } = renderGestures({ state: coneState, selectedTokenId: cone.id, canMoveToken: () => true,
      onSetSpellConeAngle, onRotateSpellCone, onResizeSpellCone });
    const pointer = (offset: MapPoint) => pointerDownAtToken(result.current.viewport, coneState, { x: cone.x + offset.x, y: cone.y + offset.y }).event;
    const diamond = (angleDegrees: number) => spellConeSpreadHandles(spellConeGeometry({ ...DEFAULT_SPELL_CONE, angleDegrees }, 5))[1];
    act(() => result.current.onCanvasPointerDown(pointer(diamond(90))));
    act(() => result.current.onCanvasPointerMove(pointer(diamond(140))));
    expect(result.current.preview).toEqual({ tokenId: cone.id, x: cone.x, y: cone.y, altitude: 0, spellConeAngle: 140 });
    expect(onSetSpellConeAngle).not.toHaveBeenCalled();
    act(() => result.current.onCanvasPointerUp(pointer(diamond(140))));
    expect(onSetSpellConeAngle).toHaveBeenCalledExactlyOnceWith(cone, 140);
    expect(onRotateSpellCone).not.toHaveBeenCalled();
    expect(onResizeSpellCone).not.toHaveBeenCalled();
  });

  it.each(["circle", "square"] as const)("previews a snapped %s resize and respects cancel and ownership", (shape) => {
    const definition = spellEffectById(`generic-${shape}`)!;
    const spell = { ...token, kind: SPELL_EFFECT_KIND, artAsset: definition.artAsset, size: definition.size };
    const spellState = { ...state, tokens: [spell] };
    const onResizeSpellEffect = vi.fn();
    const onMoveToken = vi.fn();
    const inputs = { state: spellState, selectedTokenId: spell.id, canMoveToken: () => true, onResizeSpellEffect, onMoveToken };
    const { result } = renderGestures(inputs);
    const pointer = (size: "large" | "gargantuan") => {
      const offset = spellAreaResizeOffset(shape, size);
      return pointerDownAtToken(result.current.viewport, spellState, { x: spell.x + offset.x, y: spell.y + offset.y }).event;
    };
    act(() => result.current.onCanvasPointerDown(pointer("large")));
    act(() => result.current.onCanvasPointerMove(pointer("gargantuan")));
    expect(result.current.preview).toMatchObject({ x: spell.x, y: spell.y, spellAreaSize: "gargantuan" });
    expect(onResizeSpellEffect).not.toHaveBeenCalled();
    act(() => result.current.onCanvasPointerCancel(pointer("gargantuan")));
    act(() => result.current.onCanvasPointerUp(pointer("gargantuan")));
    expect(result.current.preview).toBeNull();
    expect(onResizeSpellEffect).not.toHaveBeenCalled();
    act(() => result.current.onCanvasPointerDown(pointer("large")));
    act(() => result.current.onCanvasPointerUp(pointer("large")));
    expect(onResizeSpellEffect).not.toHaveBeenCalled();
    act(() => result.current.onCanvasPointerDown(pointer("large")));
    act(() => result.current.onCanvasPointerUp(pointer("gargantuan")));
    expect(onResizeSpellEffect).toHaveBeenCalledExactlyOnceWith(spell, definition, "gargantuan");
    expect(onMoveToken).not.toHaveBeenCalled();
    const other = renderGestures({ ...inputs, state: { ...state, tokens: [{ ...spell, controlledByViewer: false }] }, canMoveToken: () => false });
    expect(other.result.current.spellHandlesTokenId).toBeNull();
  });

  it("moves a selected cone by its interior and discards a cancelled corner drag", () => {
    const cone = { ...token, kind: SPELL_EFFECT_KIND, artAsset: SPELL_CONE_ART };
    const coneState = { ...state, tokens: [cone] };
    const onMoveToken = vi.fn();
    const onRotateSpellCone = vi.fn();
    const { result } = renderGestures({
      state: coneState, selectedTokenId: cone.id, canMoveToken: () => true, onMoveToken, onRotateSpellCone,
    });
    const pointer = (x: number, y: number) => pointerDownAtToken(result.current.viewport, coneState, { x, y }).event;
    act(() => result.current.onCanvasPointerDown(pointer(7, 5)));
    act(() => result.current.onCanvasPointerUp(pointer(8, 6)));
    expect(onMoveToken).toHaveBeenCalledExactlyOnceWith(cone.id, { x: 6, y: 6, altitude: 0 });

    const corner = 6 / Math.sqrt(2);
    act(() => result.current.onCanvasPointerDown(pointer(cone.x + corner, cone.y + corner)));
    const end = pointer(5, 10);
    act(() => result.current.onCanvasPointerMove(end));
    expect(result.current.preview?.spellConeDirection).toBe(135);
    act(() => result.current.onCanvasPointerCancel(end));
    act(() => result.current.onCanvasPointerUp(end));
    expect(onRotateSpellCone).not.toHaveBeenCalled();
    expect(result.current.preview).toBeNull();
  });

  it("completes a token move and altitude change without a pointer", () => {
    const onMoveToken = vi.fn();
    const { result, onSelectToken } = renderGestures({
      selectedTokenId: token.id,
      canMoveToken: () => true,
      onMoveToken,
    });

    act(() => result.current.onCanvasFocus());
    act(() => result.current.onCanvasKeyDown(keyboardEvent(" ")));
    expect(onSelectToken).toHaveBeenCalledWith(token.id);
    expect(result.current.dragging).toBe(true);

    act(() => result.current.onCanvasKeyDown(keyboardEvent("ArrowRight")));
    act(() => result.current.onCanvasKeyDown(keyboardEvent("PageUp")));
    act(() => result.current.onCanvasKeyDown(keyboardEvent("Enter")));

    expect(onMoveToken).toHaveBeenCalledWith(token.id, { x: 6, y: 5, altitude: 5 });
    expect(result.current.dragging).toBe(false);
    expect(result.current.keyboardStatus).toContain("Move submitted");
  });

  it("stages and cancels a keyboard move without publishing it", () => {
    const onMoveToken = vi.fn();
    const { result } = renderGestures({ selectedTokenId: token.id, canMoveToken: () => true, onMoveToken });
    act(() => result.current.onCanvasFocus());
    act(() => result.current.onCanvasKeyDown(keyboardEvent(" ")));
    act(() => result.current.onCanvasKeyDown(keyboardEvent("ArrowDown")));
    act(() => result.current.onCanvasKeyDown(keyboardEvent("Escape")));
    expect(onMoveToken).not.toHaveBeenCalled();
    expect(result.current.preview).toBeNull();
    expect(result.current.keyboardStatus).toContain("cancelled");
  });

  it("creates a tactical line with two keyboard activations while keeping the tool active", () => {
    const onAddAnnotation = vi.fn();
    const { result } = renderGestures({ annotationMode: "drawing", onAddAnnotation });
    act(() => result.current.onCanvasFocus());
    expect(result.current.keyboardCursor).toBeNull();
    act(() => result.current.onCanvasKeyDown(keyboardEvent("ArrowRight")));
    const start = result.current.keyboardCursor;
    act(() => result.current.onCanvasKeyDown(keyboardEvent("Enter")));
    act(() => result.current.onCanvasKeyDown(keyboardEvent("ArrowRight")));
    act(() => result.current.onCanvasKeyDown(keyboardEvent("Enter")));
    expect(onAddAnnotation).toHaveBeenCalledWith("drawing", start, expect.objectContaining({ x: start!.x + 1, y: start!.y }));
    expect(result.current.keyboardStatus).toContain("tool remains active");
  });

  it("selects and reshapes a shared-fog corner with the keyboard", () => {
    const centeredFogState = {
      ...state,
      encounter: {
        ...state.encounter,
        mapPackage: {
          ...state.encounter.mapPackage,
          fog: {
            ...state.encounter.mapPackage!.fog,
            sharedPolygon: [{ x: 12.5, y: 8.5 }, { x: 24, y: 0 }, { x: 24, y: 16 }, { x: 0, y: 16 }],
          },
        },
      },
    } as EncounterState;
    const dm = { ...participant, role: "dm" as const };
    const { result, onUpdateSharedFog } = renderGestures({ state: centeredFogState, participant: dm, playerCharacter: null });
    act(() => result.current.toggleSharedFogEditing());
    act(() => result.current.onCanvasFocus());
    act(() => result.current.onCanvasKeyDown(keyboardEvent("Enter")));
    act(() => result.current.onCanvasKeyDown(keyboardEvent("ArrowLeft")));
    act(() => result.current.onCanvasKeyDown(keyboardEvent("Enter")));
    expect(onUpdateSharedFog).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ x: 11.5, y: 8.5 })]));
  });

  it("zooms from a Safari trackpad pinch without double-applying wheel zoom", () => {
    const canvas = document.createElement("canvas");
    const rect = { left: 100, top: 50, width: 1200, height: 800 } as DOMRect;
    vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(rect);
    const canvasRef = { current: canvas };
    const { result } = renderGestures({ canvasRef });
    const gestureEvent = (type: string, scale: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(event, {
        scale: { value: scale },
        clientX: { value: rect.left + rect.width * 0.25 },
        clientY: { value: rect.top + rect.height * 0.75 },
      });
      return event;
    };

    act(() => canvas.dispatchEvent(gestureEvent("gesturestart", 1)));
    act(() => canvas.dispatchEvent(gestureEvent("gesturechange", 2)));
    expect(result.current.viewport).toMatchObject({ zoom: 2, fit: false });

    const wheelEvent = {
      currentTarget: canvas,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
      deltaY: -100,
      preventDefault: vi.fn(),
    } as unknown as React.WheelEvent<HTMLCanvasElement>;
    act(() => result.current.onCanvasWheel(wheelEvent));
    expect(result.current.viewport.zoom).toBe(2);
    expect(wheelEvent.preventDefault).toHaveBeenCalledOnce();

    act(() => canvas.dispatchEvent(gestureEvent("gestureend", 2)));
    act(() => result.current.onCanvasWheel(wheelEvent));
    expect(result.current.viewport.zoom).toBeGreaterThan(2);
  });

  it("zooms with two touch pointers without publishing the first touch as a pan or token move", () => {
    const canvas = {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 } as DOMRect),
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => true,
      releasePointerCapture: vi.fn(),
    } as unknown as HTMLCanvasElement;
    const { result } = renderGestures();
    const touchEvent = (pointerId: number, clientX: number, clientY: number) => ({
      button: 0,
      pointerId,
      pointerType: "touch",
      clientX,
      clientY,
      currentTarget: canvas,
      preventDefault: vi.fn(),
    } as unknown as React.PointerEvent<HTMLCanvasElement>);
    const first = touchEvent(11, 400, 400);
    const second = touchEvent(12, 800, 400);

    act(() => result.current.onCanvasPointerDown(first));
    expect(result.current.panning).toBe(true);
    act(() => result.current.onCanvasPointerDown(second));
    expect(result.current.panning).toBe(false);

    act(() => result.current.onCanvasPointerMove(touchEvent(12, 1000, 400)));
    expect(result.current.viewport).toMatchObject({ zoom: 1.5, fit: false });

    act(() => result.current.onCanvasPointerUp(touchEvent(12, 1000, 400)));
    act(() => result.current.onCanvasPointerUp(first));
    expect(result.current.preview).toBeNull();
  });

  it("keeps touch focus from painting a keyboard cursor and clears a keyboard cursor on touch", () => {
    const { result } = renderGestures();
    act(() => result.current.onCanvasFocus());
    expect(result.current.keyboardCursor).toBeNull();

    act(() => result.current.onCanvasKeyDown(keyboardEvent("ArrowRight")));
    expect(result.current.keyboardCursor).not.toBeNull();

    const rect = { left: 0, top: 0, width: 1200, height: 800 } as DOMRect;
    const canvas = {
      getBoundingClientRect: () => rect,
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => false,
      releasePointerCapture: vi.fn(),
    } as unknown as HTMLCanvasElement;
    const touch = {
      button: 0,
      pointerId: 13,
      pointerType: "touch",
      clientX: 900,
      clientY: 600,
      currentTarget: canvas,
      preventDefault: vi.fn(),
    } as unknown as React.PointerEvent<HTMLCanvasElement>;
    act(() => result.current.onCanvasPointerDown(touch));
    expect(result.current.keyboardCursor).toBeNull();
  });

  it("owns fit/reset viewport and shared-fog editing state", () => {
    const { result, onUpdateSharedFog } = renderGestures();
    act(() => result.current.fitViewport());
    expect(result.current.viewport).toMatchObject({ fit: true, centerX: 12, centerY: 8 });

    act(() => result.current.toggleSharedFogEditing());
    expect(result.current.editingSharedFog).toBe(true);
    expect(result.current.sharedFogPreview).toHaveLength(8);

    act(() => result.current.addSharedFogPoint());
    expect(onUpdateSharedFog).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ x: expect.any(Number), y: expect.any(Number) })]));
    expect(onUpdateSharedFog.mock.calls.at(-1)?.[0]).toHaveLength(9);

    act(() => result.current.resetViewport());
    expect(result.current.viewport).toMatchObject({ fit: false, zoom: 1, centerX: 12, centerY: 8 });
  });

  it("routes a canvas token hit through the selection port", () => {
    const { result, onSelectToken } = renderGestures();
    const { event } = pointerDownAtToken(result.current.viewport, state, token);

    act(() => result.current.onCanvasPointerDown(event));
    expect(onSelectToken).toHaveBeenCalledWith(token.id);
  });

  it.each(["paused", "reconnecting", "busy"])("keeps ordinary-token inspection available while movement is unavailable because the app is %s", (reason) => {
    const unavailableState = reason === "paused"
      ? { ...state, encounter: { ...state.encounter, status: "paused" } } as EncounterState
      : state;
    const canMoveToken = vi.fn(() => true);
    const onMoveToken = vi.fn();
    const { result, onSelectToken } = renderGestures({
      state: unavailableState,
      movementEnabled: false,
      canMoveToken,
      onMoveToken,
    });
    const { canvas, event } = pointerDownAtToken(result.current.viewport, unavailableState, token);

    act(() => result.current.onCanvasPointerDown(event));

    expect(onSelectToken).toHaveBeenCalledWith(token.id);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(canMoveToken).not.toHaveBeenCalled();
    expect(canvas.setPointerCapture).not.toHaveBeenCalled();
    expect(result.current.dragging).toBe(false);
    expect(result.current.preview).toBeNull();
    expect(onMoveToken).not.toHaveBeenCalled();
  });

  it("selects a foreign token under strict movement without starting a drag", () => {
    const foreignToken = {
      ...token,
      id: "token-foreign",
      name: "Owlbear",
      kind: "monster",
      controlledByViewer: false,
    } as SharedToken;
    const strictState = {
      ...state,
      encounter: { ...state.encounter, strictMovement: true },
      tokens: [foreignToken],
    } as EncounterState;
    const canMoveToken = vi.fn(() => false);
    const { result, onSelectToken } = renderGestures({ state: strictState, canMoveToken });
    const { canvas, event } = pointerDownAtToken(result.current.viewport, strictState, foreignToken);

    act(() => result.current.onCanvasPointerDown(event));

    expect(onSelectToken).toHaveBeenCalledWith(foreignToken.id);
    expect(canMoveToken).toHaveBeenCalledWith(foreignToken);
    expect(canvas.setPointerCapture).not.toHaveBeenCalled();
    expect(result.current.dragging).toBe(false);
  });

  it("keeps persistent spell inspection aligned with ordinary tokens while movement is unavailable", () => {
    const spellToken = {
      ...token,
      id: "spell-1",
      name: "Spell Circle",
      kind: SPELL_EFFECT_KIND,
      size: "large",
      artAsset: "shape:generic-circle",
      controlledByViewer: false,
      x: 8,
    } as SharedToken;
    const spellState = { ...state, tokens: [spellToken] } as EncounterState;
    const { result, onSelectToken } = renderGestures({ state: spellState, movementEnabled: false });
    const { canvas, event } = pointerDownAtToken(result.current.viewport, spellState, spellToken);

    act(() => result.current.onCanvasPointerDown(event));

    expect(onSelectToken).toHaveBeenCalledWith(spellToken.id);
    expect(canvas.setPointerCapture).not.toHaveBeenCalled();
    expect(result.current.dragging).toBe(false);
  });

  it("opens quick actions on release of a stationary token without recording a move", () => {
    const onMoveToken = vi.fn();
    const onTokenTap = vi.fn();
    const { result } = renderGestures({ canMoveToken: () => true, onMoveToken, onTokenTap });
    const { event } = pointerDownAtToken(result.current.viewport, state, token);
    act(() => result.current.onCanvasPointerDown(event));
    expect(onTokenTap).not.toHaveBeenCalled();
    act(() => result.current.onCanvasPointerUp(event));
    expect(onTokenTap).toHaveBeenCalledWith(token, {
      x: 100 * event.clientX / 1200, y: 100 * event.clientY / 800,
    });
    expect(onMoveToken).not.toHaveBeenCalled();
  });

  it("publishes a completed token drag through the movement port", () => {
    const onMoveToken = vi.fn();
    const onTokenTap = vi.fn();
    const { result } = renderGestures({ canMoveToken: () => true, onMoveToken, onTokenTap });
    const rect = { left: 0, top: 0, width: 1200, height: 800 } as DOMRect;
    const canvas = {
      getBoundingClientRect: () => rect,
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => true,
      releasePointerCapture: vi.fn(),
    } as unknown as HTMLCanvasElement;
    const geometry = viewportGeometry(result.current.viewport, state, rect.width, rect.height);
    const pointerEvent = (x: number, y: number) => ({
      button: 0,
      pointerId: 7,
      clientX: rect.left + geometry.offsetX + (x - geometry.panX) * geometry.cellSize,
      clientY: rect.top + geometry.offsetY + (y - geometry.panY) * geometry.cellSize,
      currentTarget: canvas,
      preventDefault: vi.fn(),
    } as unknown as React.PointerEvent<HTMLCanvasElement>);

    act(() => result.current.onCanvasPointerDown(pointerEvent(token.x, token.y)));
    act(() => result.current.onCanvasPointerMove(pointerEvent(token.x + 2, token.y + 1)));
    act(() => result.current.onCanvasPointerUp(pointerEvent(token.x + 2, token.y + 1)));

    expect(onMoveToken).toHaveBeenCalledOnce();
    expect(onTokenTap).not.toHaveBeenCalled();
    expect(onMoveToken).toHaveBeenCalledWith(token.id, expect.objectContaining({ x: token.x + 2, y: token.y + 1, altitude: 0 }));
  });

  it("uses the wheel to change altitude while dragging and commits height with the move", () => {
    const onMoveToken = vi.fn();
    const { result } = renderGestures({ canMoveToken: () => true, onMoveToken });
    const rect = { left: 0, top: 0, width: 1200, height: 800 } as DOMRect;
    const canvas = {
      getBoundingClientRect: () => rect,
      setPointerCapture: vi.fn(),
      hasPointerCapture: () => true,
      releasePointerCapture: vi.fn(),
    } as unknown as HTMLCanvasElement;
    const geometry = viewportGeometry(result.current.viewport, state, rect.width, rect.height);
    const pointerEvent = {
      button: 0, pointerId: 9,
      clientX: geometry.offsetX + (token.x - geometry.panX) * geometry.cellSize,
      clientY: geometry.offsetY + (token.y - geometry.panY) * geometry.cellSize,
      currentTarget: canvas, preventDefault: vi.fn(),
    } as unknown as React.PointerEvent<HTMLCanvasElement>;
    act(() => result.current.onCanvasPointerDown(pointerEvent));
    const wheelEvent = { currentTarget: canvas, clientX: 0, clientY: 0, deltaY: -100, preventDefault: vi.fn() } as unknown as React.WheelEvent<HTMLCanvasElement>;
    act(() => result.current.onCanvasWheel(wheelEvent));
    expect(result.current.preview).toMatchObject({ altitude: 5 });
    act(() => result.current.onCanvasPointerUp(pointerEvent));
    expect(onMoveToken).toHaveBeenCalledWith(token.id, expect.objectContaining({ altitude: 5 }));
  });
});
