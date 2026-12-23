import { createEncounter, createToken } from "../fixtures/encounter";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawMap, type BattleMapViewport } from "@/app/battle-map-renderer";
import { renderMapPackageToContext } from "@/app/map-scene-renderer";
import { useMapAssets } from "@/app/use-map-assets";
import type { EncounterState, ParticipantSession, SharedToken } from "@/shared/contracts";
import type { MapPackage } from "@/shared/map-package";
import { SPELL_CONE_ART, SPELL_CONE_HANDLE_RADIUS_PX, SPELL_EFFECT_KIND } from "@/shared/spell-effects";

const participant: ParticipantSession = { id: "player-1", name: "Dan", role: "player", sessionSecret: "secret" };
const viewport: BattleMapViewport = { zoom: 1, centerX: 12, centerY: 8, mapKey: "empty:24x16", fit: false };

function createState(tokens: SharedToken[] = [], mapPackage: MapPackage | null = null): EncounterState {
  return createEncounter(participant, tokens, { mapPackage });
}

function contextMock() {
  return {
    globalAlpha: 1,
    setTransform: vi.fn(), clearRect: vi.fn(), fillRect: vi.fn(), drawImage: vi.fn(),
    save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(), clip: vi.fn(),
    beginPath: vi.fn(), closePath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), arc: vi.fn(), rect: vi.fn(),
    fill: vi.fn(), stroke: vi.fn(), strokeRect: vi.fn(), roundRect: vi.fn(), setLineDash: vi.fn(),
    fillText: vi.fn(), strokeText: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 6 })),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  } as unknown as CanvasRenderingContext2D;
}

function mockCanvas(width: number, height: number) {
  const context = contextMock();
  const canvas = document.createElement("canvas");
  Object.defineProperty(canvas, "getBoundingClientRect", { value: () => ({ left: 0, top: 0, width, height }) });
  Object.defineProperty(canvas, "getContext", { value: () => context });
  return { context, canvas };
}

describe("executable canvas adapters", () => {
  it("draws only a two-cell centerline for a hidden cone's projected hint", () => {
    const { context, canvas } = mockCanvas(1200, 800);
    const state = { ...createState(), spellConeHints: [{ x: 6, y: 6, directionDegrees: 90 }] };
    drawMap(canvas, state, null, null, null, null, participant, null, new Map(), viewport, new Map(), 1_000, null, null, 0.4, true, true, null, null, null);
    expect(context.moveTo).toHaveBeenCalledWith(300, 300);
    expect(context.lineTo).toHaveBeenCalledWith(400, 300);
    expect(context.arc).not.toHaveBeenCalled();
  });

  it("paints both handles at the forward corners of the local cone rotation preview", () => {
    const { context, canvas } = mockCanvas(1200, 800);
    const cone = createToken({ kind: SPELL_EFFECT_KIND, artAsset: SPELL_CONE_ART });
    const preview = { tokenId: cone.id, x: cone.x, y: cone.y, altitude: 0, spellConeDirection: 180 };

    drawMap(canvas, createState([cone]), preview, null, null, null, participant, null, new Map(), viewport, new Map(), 1_000, cone.id, null, 0.4, true, true, null, null, null, cone.id);

    const corner = 300 / Math.sqrt(2);
    const handles = vi.mocked(context.arc).mock.calls.filter(([, , radius]) => radius === SPELL_CONE_HANDLE_RADIUS_PX);
    expect(handles).toHaveLength(2);
    expect(handles[0][0]).toBeCloseTo(300 + corner);
    expect(handles[1][0]).toBeCloseTo(300 - corner);
    expect(handles[0][1]).toBeCloseTo(300 + corner);
    expect(handles[1][1]).toBeCloseTo(300 + corner);
  });

  it("paints a high-contrast keyboard cursor on the real map canvas", () => {
    const { context, canvas } = mockCanvas(800, 500);

    drawMap(canvas, createState(), null, null, null, null, participant, null, new Map(), viewport, new Map(), 1_000, null, null, 0.4, true, true, null, null, { x: 12, y: 8 });

    expect(context.arc).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), expect.any(Number), 0, Math.PI * 2);
    expect(context.setLineDash).toHaveBeenCalledWith([4, 3]);
  });

  it("draws collision-laid-out names through the real battle-map renderer", () => {
    const { context, canvas } = mockCanvas(800, 500);
    const selected = createToken({ id: "selected", name: "Selected Hero", x: 10, y: 8 });
    const crowded = createToken({ id: "crowded", name: "Crowded Monster", size: "large", controller: { name: "Kevin" }, controlledByViewer: false, x: 10.25, y: 8 });

    drawMap(canvas, createState([crowded, selected]), null, null, null, null, participant, null, new Map(), viewport, new Map(), 1_000, selected.id, null, 0.4, true, true, null, null, null);

    expect(context.fillText).toHaveBeenCalledWith("Selected Hero", expect.any(Number), expect.any(Number));
    const rectangles = vi.mocked(context.roundRect).mock.calls;
    expect(rectangles).toHaveLength(2);
    const [[x, y, width, height], [x2, y2, width2, height2]] = rectangles;
    expect(x + width <= x2 || x2 + width2 <= x || y + height <= y2 || y2 + height2 <= y).toBe(true);
  });

  it("keeps a selected name on screen when a crowd blocks the corner", () => {
    const { canvas, context } = mockCanvas(1200, 800);
    const tokens = Array.from({ length: 12 }, (_, i) => createToken({
      id: String(i), name: `Character ${i}`, x: i % 3 + 0.5, y: Math.floor(i / 3) + 0.5,
    }));
    drawMap(canvas, createState(tokens), null, null, null, null, participant, null, new Map(), viewport, new Map(), 1_000, "0", null, 0.4, true, true, null, null, null);
    const labels = vi.mocked(context.fillText).mock.calls.filter(([name]) => name.startsWith("Character"));
    expect(labels[0][0]).toBe("Character 0");
    expect(labels[0][1]).toBeGreaterThanOrEqual(context.measureText("Character 0").width / 2);
    expect(labels.length).toBeLessThan(tokens.length);
    for (const [x, y, w, h] of vi.mocked(context.roundRect).mock.calls) {
      expect(x >= 0 && y >= 0 && x + w <= 1200 && y + h <= 800).toBe(true);
    }
  });

  it("caps backing-canvas density while keeping CSS-pixel geometry", () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3 });
    try {
      const { context, canvas } = mockCanvas(400, 240);

      drawMap(canvas, createState(), null, null, null, null, participant, null, new Map(), viewport, new Map(), 1_000, null, null, 0.4, true, true, null, null, null);

      expect(canvas.width).toBe(800);
      expect(canvas.height).toBe(480);
      expect(context.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
    } finally {
      if (originalDescriptor) Object.defineProperty(window, "devicePixelRatio", originalDescriptor);
      else Reflect.deleteProperty(window, "devicePixelRatio");
    }
  });

  it("builds dynamic fog in a bounded offscreen mask before compositing it", () => {
    const context = contextMock();
    const maskContext = contextMock();
    const maskCanvas = { width: 0, height: 0, getContext: () => maskContext } as unknown as HTMLCanvasElement;
    const canvas = {
      width: 0,
      height: 0,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 240 }),
      getContext: () => context,
      ownerDocument: { createElement: () => maskCanvas },
    } as unknown as HTMLCanvasElement;
    const state = createState();
    state.encounter.fogVisibility = {
      mode: "dynamic",
      polygons: [[{ x: 1, y: 1 }, { x: 5, y: 1 }, { x: 3, y: 4 }]],
      revealedCircles: [{ id: "tree", x: 6, y: 6, radius: 1 }],
    };

    drawMap(canvas, state, null, null, null, null, participant, null, new Map(), viewport, new Map(), 1_000, null, null, 0.4, true, true, null, null, null);

    expect(maskContext.fillRect).toHaveBeenCalledWith(0, 0, 400, 240);
    expect(maskContext.closePath).toHaveBeenCalled();
    expect(maskContext.arc).toHaveBeenCalled();
    expect(context.drawImage).toHaveBeenCalledWith(maskCanvas, 0, 0, 400, 240);
  });

  it("draws the full scene directly before its deterministic overlay", () => {
    const context = contextMock();
    const image = {} as HTMLImageElement;
    const map = {
      width: 24,
      height: 16,
      visual: { assetUrl: "/map-assets/test.png" },
      walls: [{ id: "wall-1", x1: 1, y1: 1, x2: 2, y2: 1, style: "stone" }],
      portals: [], labels: [], notes: [],
    } as unknown as MapPackage;

    renderMapPackageToContext(context, map, new Map([[map.visual.assetUrl, image]]), 10, 10);

    expect(context.drawImage).toHaveBeenCalledWith(image, 0, 0, 240, 160);
    expect(context.moveTo).toHaveBeenCalledWith(10, 10);
    expect(context.lineTo).toHaveBeenCalledWith(20, 10);
  });
});

describe("useMapAssets", () => {
  const originalImage = globalThis.Image;
  const originalMatchMedia = window.matchMedia;
  const originalRequestAnimationFrame = globalThis.requestAnimationFrame;
  const originalCancelAnimationFrame = globalThis.cancelAnimationFrame;
  const originalResizeObserver = globalThis.ResizeObserver;
  let images: Array<{ src: string }>;
  let failedSources: Set<string>;

  beforeEach(() => {
    images = [];
    failedSources = new Set();
    class FakeImage {
      onload: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      width = 100;
      height = 100;
      private value = "";
      constructor() { images.push(this); }
      get src() { return this.value; }
      set src(value: string) {
        this.value = value;
        if (value) queueMicrotask(() => failedSources.has(value)
          ? this.onerror?.(new Event("error"))
          : this.onload?.(new Event("load")));
      }
    }
    globalThis.Image = FakeImage as unknown as typeof Image;
    window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia;
    globalThis.requestAnimationFrame = vi.fn(() => 1);
    globalThis.cancelAnimationFrame = vi.fn();
  });

  afterEach(() => {
    globalThis.Image = originalImage;
    window.matchMedia = originalMatchMedia;
    globalThis.requestAnimationFrame = originalRequestAnimationFrame;
    globalThis.cancelAnimationFrame = originalCancelAnimationFrame;
    if (originalResizeObserver) globalThis.ResizeObserver = originalResizeObserver;
    else Reflect.deleteProperty(globalThis, "ResizeObserver");
  });

  function renderAssets(initialState: EncounterState, canvas: HTMLCanvasElement | null = null) {
    const canvasRef = { current: canvas };
    const pingStartedAtRef = { current: new Map(initialState.annotations.map((a) => [a.id, Date.now()])) };
    const inputs = (state: EncounterState): Parameters<typeof useMapAssets>[0] => ({
      active: true,
      state,
      participant,
      preview: null,
      placementPreview: null,
      spellPlacementPreview: null,
      dragOrigin: null,
      viewport,
      selectedTokenId: null,
      selectedMapNoteId: null,
      gridOpacity: 0.4,
      showColoredTokenCenters: true,
      showHealthRings: true,
      sharedFogPreview: null,
      selectedSharedFogVertex: null,
      keyboardCursor: null,
      pingStartedAtRef,
      canvasRef,
    });
    const initialProps: { state: EncounterState; active?: boolean } = { state: initialState };
    return renderHook(({ state, active = true }) => useMapAssets({ ...inputs(state), active }), { initialProps });
  }

  it("retains unchanged token images across authoritative array replacement and loads only additions", async () => {
    const first = createToken({ artAsset: "/assets/tokens/hero.png" });
    const view = renderAssets(createState([first]));
    await waitFor(() => expect(images.filter((image) => image.src)).toHaveLength(1));

    view.rerender({ state: createState([{ ...first }]) });
    await act(async () => Promise.resolve());
    expect(images.filter((image) => image.src)).toHaveLength(1);

    const second = createToken({ id: "token-2", artAsset: "/assets/tokens/owlbear.png" });
    view.rerender({ state: createState([{ ...first }, second]) });
    await waitFor(() => expect(images.filter((image) => image.src)).toHaveLength(2));
    expect(images.map((image) => image.src).sort()).toEqual(["/assets/tokens/hero.png", "/assets/tokens/owlbear.png"]);

    view.rerender({ state: createState([second]) });
    await waitFor(() => expect(images[0].src).toBe(""));
    view.unmount();
    expect(images[1].src).toBe("");
  });

  it("keeps an equivalent full-scene package cached across state replacement", async () => {
    const map = {
      format: "dnd-battle-map", version: 1, id: "map-1", name: "Map", description: "", biome: "forest", mood: "daylight", seed: "seed",
      width: 24, height: 16,
      visual: { kind: "generated-scene", assetUrl: "/map-assets/map.png", pixelWidth: 3072, pixelHeight: 2048 },
      walls: [], portals: [], labels: [], notes: [],
      fog: { mode: "off", sharedPolygon: [{ x: 0, y: 0 }, { x: 24, y: 0 }, { x: 24, y: 16 }], walls: [], doors: [], circles: [] },
      source: { kind: "generated-scene" }, createdAt: 1,
    } as MapPackage;
    const view = renderAssets(createState([], map));
    await waitFor(() => expect(view.result.current.renderedMapScene?.mapId).toBe(map.id));

    view.rerender({ state: createState([], structuredClone(map)) });
    await act(async () => Promise.resolve());

    expect(images.filter((image) => image.src === map.visual.assetUrl)).toHaveLength(1);
  });

  it("falls back cleanly when token artwork cannot load", async () => {
    failedSources.add("/assets/tokens/broken.png");
    const view = renderAssets(createState([createToken({ artAsset: "/assets/tokens/broken.png" })]));
    await waitFor(() => expect(images).toHaveLength(1));
    await act(async () => Promise.resolve());
    expect(view.result.current.tokenArt.size).toBe(0);
  });

  it("coalesces resize paints into an animation frame and cleans up the observer", () => {
    const parent = document.createElement("div");
    const { context, canvas } = mockCanvas(800, 500);
    Object.defineProperty(canvas, "parentElement", { value: parent });

    let resizeCallback: ResizeObserverCallback | null = null;
    const observe = vi.fn();
    const disconnect = vi.fn();
    globalThis.ResizeObserver = class {
      constructor(callback: ResizeObserverCallback) { resizeCallback = callback; }
      observe = observe;
      unobserve = vi.fn();
      disconnect = disconnect;
    };

    const view = renderAssets(createState(), canvas);
    expect(observe).toHaveBeenCalledWith(parent);
    view.rerender({ state: createState([createToken()]) });
    expect(observe).toHaveBeenCalledOnce();
    const paintsBeforeResize = vi.mocked(context.clearRect).mock.calls.length;

    act(() => resizeCallback?.([], {} as ResizeObserver));
    expect(cancelAnimationFrame).toHaveBeenCalledWith(0);
    expect(requestAnimationFrame).toHaveBeenCalledOnce();
    act(() => vi.mocked(requestAnimationFrame).mock.calls[0][0](1));
    expect(context.clearRect).toHaveBeenCalledTimes(paintsBeforeResize + 1);

    view.unmount();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(cancelAnimationFrame).toHaveBeenLastCalledWith(1);
  });

  it("does not schedule animation frames for a static generic spell", () => {
    renderAssets(createState([createToken({ kind: SPELL_EFFECT_KIND, artAsset: "shape:generic-square" })]));
    expect(requestAnimationFrame).not.toHaveBeenCalled();
  });

  it("paints the last frame to clear pings and spotlights, then stops", () => {
    const { canvas, context } = mockCanvas(1200, 800);
    globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000);
    try {
      const state = createState();
      state.annotations = (["ping", "spotlight", "neon-spotlight"] as const).map((type) => ({
        id: type, type, x: 6, y: 6, x2: null, y2: null, label: null, color: "#ffffff", createdBy: "Dan", expiresAt: 6_500,
      }));
      renderAssets(state, canvas);
      expect(context.arc).toHaveBeenCalledWith(300, 300, 6, 0, Math.PI * 2);
      expect(context.createLinearGradient).toHaveBeenCalled();
      expect(context.fillText).toHaveBeenCalledWith("LOOK HERE!", expect.any(Number), expect.any(Number));
      const frames = vi.mocked(requestAnimationFrame).mock.calls;
      now.mockReturnValue(3_000);
      vi.mocked(context.arc).mockClear();
      act(() => frames[0][0](50));
      expect(context.arc).not.toHaveBeenCalledWith(300, 300, 6, 0, Math.PI * 2);
      now.mockReturnValue(6_500);
      vi.mocked(context.fillText).mockClear();
      act(() => frames[1][0](100));
      expect(context.clearRect).toHaveBeenCalledTimes(3);
      expect(context.fillText).not.toHaveBeenCalled();
      expect(frames).toHaveLength(2);
    } finally { now.mockRestore(); }
  });

  it("animates attached effects without a spell and stops after removal", () => {
    const { canvas, context } = mockCanvas(1200, 800);
    globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    const effects = ["Bless", "Haste"].map((name) => ({
      name, id: name, type: "buff", durationRounds: null, expiresRound: null, reminderTiming: "", due: false,
    }));
    const view = renderAssets(createState([createToken({ effects })]), canvas);
    expect(requestAnimationFrame).toHaveBeenCalledOnce();
    const animated = vi.mocked(context.arc).mock.calls.length;
    vi.mocked(context.arc).mockClear();
    view.rerender({ state: createState([createToken()]) });
    expect(vi.mocked(context.arc).mock.calls.length).toBeLessThan(animated);
    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);
    expect(requestAnimationFrame).toHaveBeenCalledOnce();
  });

  it("stops live animation during setup and resumes on return", () => {
    const state = createState([createToken({ kind: SPELL_EFFECT_KIND, artAsset: "/assets/spells/magic-circle-vfx.png" })]);
    const view = renderAssets(state);
    view.rerender({ state, active: false });
    expect(cancelAnimationFrame).toHaveBeenCalledWith(1);
    expect(requestAnimationFrame).toHaveBeenCalledOnce();
    view.rerender({ state });
    expect(requestAnimationFrame).toHaveBeenCalledTimes(2);
  });

  it("honors reduced motion without starting a frame loop", () => {
    window.matchMedia = vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia;
    renderAssets(createState([createToken({ kind: SPELL_EFFECT_KIND, artAsset: "/assets/spells/magic-circle-vfx.png" })]));
    expect(requestAnimationFrame).not.toHaveBeenCalled();
  });

  it("interpolates incoming remote drag previews on the canvas and stops when cleared", () => {
    const { canvas, context } = mockCanvas(1200, 800);
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    let listener: ((previews: Array<{
      tokenId: string;
      participantId: string;
      participantName: string;
      x: number;
      y: number;
      altitude: number;
      updatedAt: number;
    }>) => void) | null = null;
    const subscribeRemotePreviews = vi.fn((cb: NonNullable<typeof listener>) => {
      listener = cb;
      cb([]);
      return () => { listener = null; };
    });
    const hero = createToken({ id: "hero-1", name: "Dar'eleth", x: 4, y: 4 });
    const state = createState([hero]);
    const canvasRef = { current: canvas };
    const pingStartedAtRef = { current: new Map<string, number>() };
    const view = renderHook(() => useMapAssets({
      active: true,
      state,
      participant,
      preview: null,
      placementPreview: null,
      spellPlacementPreview: null,
      dragOrigin: null,
      viewport,
      selectedTokenId: null,
      selectedMapNoteId: null,
      gridOpacity: 0.4,
      showColoredTokenCenters: true,
      showHealthRings: true,
      sharedFogPreview: null,
      selectedSharedFogVertex: null,
      keyboardCursor: null,
      pingStartedAtRef,
      canvasRef,
      subscribeRemotePreviews,
    }));
    expect(subscribeRemotePreviews).toHaveBeenCalledOnce();
    vi.mocked(context.setLineDash).mockClear();

    const frames = vi.mocked(requestAnimationFrame).mock.calls;
    act(() => {
      listener?.([{
        tokenId: hero.id,
        participantId: "other-player",
        participantName: "Barry",
        x: 9,
        y: 7,
        altitude: 0,
        updatedAt: 1_000,
      }]);
    });
    expect(frames.length).toBeGreaterThanOrEqual(1);
    act(() => frames[frames.length - 1][0](performance.now() + 16));
    expect(context.setLineDash).toHaveBeenCalledWith([4, 5]);

    // Sending a second preview while already animating keeps the active loop.
    act(() => {
      listener?.([{
        tokenId: hero.id,
        participantId: "other-player",
        participantName: "Barry",
        x: 9.001,
        y: 7.001,
        altitude: 0,
        updatedAt: 1_050,
      }]);
    });
    // Clearing previews cancels the remote motion frame loop cleanly.
    act(() => { listener?.([]); });
    expect(cancelAnimationFrame).toHaveBeenCalled();

    // Unmount cleanup cancels any active frame loop and unsubscribes.
    act(() => {
      listener?.([{
        tokenId: hero.id,
        participantId: "other-player",
        participantName: "Barry",
        x: 11,
        y: 8,
        altitude: 0,
        updatedAt: 1_100,
      }]);
    });
    view.unmount();
    expect(listener).toBeNull();
  });

  it("renders remote live drag previews with a dashed trail and reuses the cached dynamic fog mask", () => {
    const context = contextMock();
    const maskContext = contextMock();
    const maskCanvas = { width: 0, height: 0, getContext: () => maskContext } as unknown as HTMLCanvasElement;
    const canvas = {
      width: 0,
      height: 0,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 500 }),
      getContext: () => context,
      ownerDocument: { createElement: () => maskCanvas },
    } as unknown as HTMLCanvasElement;
    const hero = createToken({ id: "hero-1", name: "Dar'eleth", x: 4, y: 4 });
    const state = createState([hero]);
    state.encounter.fogVisibility = {
      mode: "dynamic",
      polygons: [[{ x: 1, y: 1 }, { x: 10, y: 1 }, { x: 10, y: 10 }, { x: 1, y: 10 }]],
      revealedCircles: [],
    };
    const remotePreviews = new Map([[hero.id, {
      tokenId: hero.id,
      participantId: "other-1",
      participantName: "Dan",
      x: 8,
      y: 6,
      altitude: 0,
      updatedAt: 1_000,
    }]]);

    drawMap(canvas, state, null, null, null, null, participant, null, new Map(), viewport, new Map(), 1_000, null, null, 0.4, true, true, null, null, null, null, remotePreviews);
    expect(maskContext.fillRect).toHaveBeenCalledTimes(1);
    expect(context.setLineDash).toHaveBeenCalledWith([4, 5]);

    // Second frame with identical fog + viewport must reuse the cached offscreen mask.
    drawMap(canvas, state, null, null, null, null, participant, null, new Map(), viewport, new Map(), 1_050, null, null, 0.4, true, true, null, null, null, null, remotePreviews);
    expect(maskContext.fillRect).toHaveBeenCalledTimes(1);
    expect(context.drawImage).toHaveBeenCalledTimes(2);
  });
});
