"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from "react";
import { drawMap, type BattleMapViewport, type PlacementPreview, type SpellPlacementPreview, type TokenPreview } from "@/app/battle-map-renderer";
import type { EncounterState, ParticipantSession } from "@/shared/contracts";
import { mapSceneContentKey } from "@/shared/battle-map-policies";
import { battleMapAnimationIsActive } from "@/shared/battle-map-animation";
import { interpolateRemotePreview, type RemoteTokenPreview } from "@/shared/live-motion";
import { isSpellShapeArt } from "@/shared/spell-effects";

type RenderedMapScene = { mapId: string; image: HTMLImageElement };

export function useMapAssets({ active, state, participant, preview, spellHandlesTokenId, placementPreview, spellPlacementPreview, dragOrigin, viewport, selectedTokenId, selectedMapNoteId, gridOpacity, showColoredTokenCenters, showHealthRings, sharedFogPreview, selectedSharedFogVertex, keyboardCursor, pingStartedAtRef, canvasRef, subscribeRemotePreviews }: {
  active: boolean;
  state: EncounterState | null;
  participant: ParticipantSession | null;
  preview: TokenPreview | null;
  spellHandlesTokenId?: string | null;
  placementPreview: PlacementPreview | null;
  spellPlacementPreview: SpellPlacementPreview | null;
  dragOrigin: { x: number; y: number } | null;
  viewport: BattleMapViewport;
  selectedTokenId: string | null;
  selectedMapNoteId: string | null;
  gridOpacity: number;
  showColoredTokenCenters: boolean;
  showHealthRings: boolean;
  sharedFogPreview: { x: number; y: number }[] | null;
  selectedSharedFogVertex: number | null;
  keyboardCursor: { x: number; y: number } | null;
  pingStartedAtRef: RefObject<Map<string, number>>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  subscribeRemotePreviews?: (listener: (previews: RemoteTokenPreview[]) => void) => () => void;
}) {
  const [renderedMapScene, setRenderedMapScene] = useState<RenderedMapScene | null>(null);
  const [tokenArt, setTokenArt] = useState<Map<string, HTMLImageElement>>(new Map());
  const tokenArtRef = useRef(tokenArt);
  const loadingTokenArtRef = useRef(new Map<string, Promise<HTMLImageElement | null>>());
  const wantedTokenArtAssetsRef = useRef(new Set<string>());
  const canvasSizeRef = useRef<{ width: number; height: number } | null>(null);
  const remoteTargetsRef = useRef<Map<string, RemoteTokenPreview>>(new Map());
  const remoteRenderedRef = useRef<Map<string, RemoteTokenPreview>>(new Map());
  const remoteMotionFrameRef = useRef(0);
  const map = state?.encounter.mapPackage;
  const mapSceneKey = useMemo(() => mapSceneContentKey(map ?? null), [map]);
  const mapId = map?.id;
  const assetUrl = map?.visual.assetUrl;
  const placementArtCandidate = placementPreview?.creature.artAsset ?? spellPlacementPreview?.spell.artAsset ?? null;
  const placementArtAsset = isSpellShapeArt(placementArtCandidate) ? null : placementArtCandidate;
  const tokenArtAssets = useMemo(() => [...new Set([
    ...(state?.tokens.flatMap((token) => token.artAsset && !isSpellShapeArt(token.artAsset) ? [token.artAsset] : []) ?? []),
    ...(placementArtAsset ? [placementArtAsset] : []),
  ])].sort(), [placementArtAsset, state?.tokens]);
  const tokenArtAssetKey = tokenArtAssets.join("\u0000");

  useEffect(() => { tokenArtRef.current = tokenArt; }, [tokenArt]);

  useEffect(() => {
    if (!mapId || !assetUrl) {
      const timer = window.setTimeout(() => setRenderedMapScene(null), 0);
      return () => window.clearTimeout(timer);
    }
    const image = new Image();
    image.onload = () => setRenderedMapScene({ mapId, image });
    image.onerror = () => setRenderedMapScene(null);
    image.src = assetUrl;
    return () => {
      image.onload = image.onerror = null;
      image.src = "";
    };
  }, [mapSceneKey, mapId, assetUrl]);

  useEffect(() => {
    const wantedAssets = new Set(tokenArtAssets);
    wantedTokenArtAssetsRef.current = wantedAssets;
    let disposed = false;
    const removalTimer = window.setTimeout(() => {
      setTokenArt((current) => {
        const next = new Map(current);
        let changed = false;
        for (const [path, image] of current) {
          if (wantedAssets.has(path)) continue;
          image.src = "";
          next.delete(path);
          changed = true;
        }
        return changed ? next : current;
      });
    }, 0);
    const pendingEntries = tokenArtAssets.filter((path) => !tokenArt.has(path)).map((path) => {
      let pending = loadingTokenArtRef.current.get(path);
      if (!pending) {
        pending = new Promise<HTMLImageElement | null>((resolve) => {
          const image = new Image();
          image.onload = () => resolve(image);
          image.onerror = () => resolve(null);
          image.src = path;
        });
        loadingTokenArtRef.current.set(path, pending);
        void pending.then((image) => {
          loadingTokenArtRef.current.delete(path);
          if (image && !wantedTokenArtAssetsRef.current.has(path)) image.src = "";
        });
      }
      return pending.then((image) => [path, image] as const);
    });
    if (pendingEntries.length) void Promise.all(pendingEntries).then((entries) => {
      if (disposed) return;
      setTokenArt((current) => {
        const next = new Map(current);
        let changed = false;
        for (const [path, image] of entries) {
          if (!image || !wantedAssets.has(path) || next.has(path)) continue;
          next.set(path, image);
          changed = true;
        }
        return changed ? next : current;
      });
    });
    return () => { disposed = true; window.clearTimeout(removalTimer); };
    // tokenArtAssetKey is a stable content fingerprint. Replacing the token
    // array with equivalent authoritative state must not recreate its images.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenArtAssetKey]);

  useEffect(() => () => {
    wantedTokenArtAssetsRef.current.clear();
    for (const image of tokenArtRef.current.values()) image.src = "";
    loadingTokenArtRef.current.clear();
  }, []);

  const redraw = useCallback((animationNow = Date.now()) => {
    const scene = state?.encounter.mapPackage && renderedMapScene?.mapId === state.encounter.mapPackage.id ? renderedMapScene.image : null;
    if (canvasRef.current && state && participant) {
      drawMap(
        canvasRef.current,
        state,
        preview,
        placementPreview,
        spellPlacementPreview,
        dragOrigin,
        participant,
        scene,
        tokenArt,
        viewport,
        pingStartedAtRef.current,
        animationNow,
        selectedTokenId,
        selectedMapNoteId,
        gridOpacity,
        showColoredTokenCenters,
        showHealthRings,
        sharedFogPreview,
        selectedSharedFogVertex,
        keyboardCursor,
        spellHandlesTokenId,
        remoteRenderedRef.current.size > 0 ? remoteRenderedRef.current : null,
        canvasSizeRef.current,
      );
    }
  }, [canvasRef, spellHandlesTokenId, dragOrigin, gridOpacity, keyboardCursor, participant, pingStartedAtRef, placementPreview, preview, renderedMapScene, selectedMapNoteId, selectedSharedFogVertex, selectedTokenId, sharedFogPreview, showColoredTokenCenters, showHealthRings, spellPlacementPreview, state, tokenArt, viewport]);

  useEffect(() => {
    if (active) redraw();
  }, [active, redraw]);

  // Keep the observer attached through live updates and pointer movement.
  const paintLatest = useEffectEvent(() => redraw());
  const mapOpen = active && Boolean(state && participant);

  const measureCanvasSize = useEffectEvent(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      canvasSizeRef.current = null;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    canvasSizeRef.current = rect.width > 0 && rect.height > 0
      ? { width: rect.width, height: rect.height }
      : null;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!mapOpen || !canvas) return;
    measureCanvasSize();
    let frameId = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(() => {
        measureCanvasSize();
        paintLatest();
      });
    });
    observer.observe(canvas.parentElement ?? canvas);
    return () => { observer.disconnect(); window.cancelAnimationFrame(frameId); };
  }, [mapOpen, canvasRef]);

  // Smoothly interpolate incoming remote token drag previews at 60fps directly
  // on the canvas without triggering any React state re-renders.
  const syncRemotePreviews = useEffectEvent((incoming: RemoteTokenPreview[]) => {
    const reducedMotion = typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const nextTargets = new Map<string, RemoteTokenPreview>();
    for (const item of incoming) nextTargets.set(item.tokenId, item);
    remoteTargetsRef.current = nextTargets;

    for (const tokenId of remoteRenderedRef.current.keys()) {
      if (!nextTargets.has(tokenId)) remoteRenderedRef.current.delete(tokenId);
    }
    for (const [tokenId, target] of nextTargets) {
      if (reducedMotion || !remoteRenderedRef.current.has(tokenId)) {
        const committed = state?.tokens.find((token) => token.id === tokenId);
        remoteRenderedRef.current.set(
          tokenId,
          !reducedMotion && committed
            ? { ...target, x: committed.x, y: committed.y, altitude: committed.altitude }
            : target,
        );
      }
    }
    paintLatest();
    if (reducedMotion || nextTargets.size === 0) {
      if (remoteMotionFrameRef.current) {
        cancelAnimationFrame(remoteMotionFrameRef.current);
        remoteMotionFrameRef.current = 0;
      }
      return;
    }
    if (remoteMotionFrameRef.current) return;
    let lastTime = performance.now();
    const step = (now: number) => {
      const dt = Math.max(4, Math.min(64, now - lastTime));
      lastTime = now;
      const alpha = 1 - Math.exp(-dt / 42);
      let anyMoving = false;
      for (const [tokenId, target] of remoteTargetsRef.current) {
        const current = remoteRenderedRef.current.get(tokenId) ?? target;
        const next = interpolateRemotePreview(current, target, alpha);
        remoteRenderedRef.current.set(tokenId, next.value);
        if (!next.settled) anyMoving = true;
      }
      paintLatest();
      if (anyMoving && remoteTargetsRef.current.size > 0) {
        remoteMotionFrameRef.current = requestAnimationFrame(step);
      } else {
        remoteMotionFrameRef.current = 0;
      }
    };
    remoteMotionFrameRef.current = requestAnimationFrame(step);
  });

  useEffect(() => {
    if (!mapOpen || !subscribeRemotePreviews) return;
    const unsubscribe = subscribeRemotePreviews((previews) => syncRemotePreviews(previews));
    return () => {
      unsubscribe();
      if (remoteMotionFrameRef.current) {
        cancelAnimationFrame(remoteMotionFrameRef.current);
        remoteMotionFrameRef.current = 0;
      }
    };
  }, [mapOpen, subscribeRemotePreviews]);

  useEffect(() => {
    if (!mapOpen || !state || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animate = () => battleMapAnimationIsActive({
      annotations: state.annotations,
      tokens: state.tokens,
      pingStartedAt: pingStartedAtRef.current,
      spellPlacementArt: spellPlacementPreview?.spell.artAsset ?? null,
      now: Date.now(),
    });
    if (!animate()) return;
    let frameId = 0;
    let lastPaint = 0;
    const frame = (now: number) => {
      if (now - lastPaint >= 1000 / 24) {
        paintLatest();
        lastPaint = now;
        if (!animate()) return;
      }
      frameId = requestAnimationFrame(frame);
    };
    frameId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(frameId);
  }, [mapOpen, pingStartedAtRef, spellPlacementPreview?.spell.artAsset, state]);

  return { renderedMapScene, tokenArt };
}
