"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type RefObject } from "react";
import { drawMap, type BattleMapViewport, type PlacementPreview, type SpellPlacementPreview, type TokenPreview } from "@/app/battle-map-renderer";
import type { EncounterState, ParticipantSession } from "@/shared/contracts";
import { mapSceneContentKey } from "@/shared/battle-map-policies";
import { battleMapAnimationIsActive } from "@/shared/battle-map-animation";
import { isSpellShapeArt } from "@/shared/spell-effects";

type RenderedMapScene = { mapId: string; image: HTMLImageElement };

export function useMapAssets({ active, state, participant, preview, spellHandlesTokenId, placementPreview, spellPlacementPreview, dragOrigin, viewport, selectedTokenId, selectedMapNoteId, gridOpacity, showColoredTokenCenters, showHealthRings, sharedFogPreview, selectedSharedFogVertex, keyboardCursor, pingStartedAtRef, canvasRef }: {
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
}) {
  const [renderedMapScene, setRenderedMapScene] = useState<RenderedMapScene | null>(null);
  const [tokenArt, setTokenArt] = useState<Map<string, HTMLImageElement>>(new Map());
  const tokenArtRef = useRef(tokenArt);
  const loadingTokenArtRef = useRef(new Map<string, Promise<HTMLImageElement | null>>());
  const wantedTokenArtAssetsRef = useRef(new Set<string>());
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
    if (canvasRef.current && state && participant) drawMap(canvasRef.current, state, preview, placementPreview, spellPlacementPreview, dragOrigin, participant, scene, tokenArt, viewport, pingStartedAtRef.current, animationNow, selectedTokenId, selectedMapNoteId, gridOpacity, showColoredTokenCenters, showHealthRings, sharedFogPreview, selectedSharedFogVertex, keyboardCursor, spellHandlesTokenId);
  }, [canvasRef, spellHandlesTokenId, dragOrigin, gridOpacity, keyboardCursor, participant, pingStartedAtRef, placementPreview, preview, renderedMapScene, selectedMapNoteId, selectedSharedFogVertex, selectedTokenId, sharedFogPreview, showColoredTokenCenters, showHealthRings, spellPlacementPreview, state, tokenArt, viewport]);

  useEffect(() => {
    if (active) redraw();
  }, [active, redraw]);

  // Keep the observer attached through live updates and pointer movement.
  const paintLatest = useEffectEvent(() => redraw());
  const mapOpen = active && Boolean(state && participant);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!mapOpen || !canvas) return;
    let frameId = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(() => paintLatest());
    });
    observer.observe(canvas.parentElement ?? canvas);
    return () => { observer.disconnect(); window.cancelAnimationFrame(frameId); };
  }, [mapOpen, canvasRef]);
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
