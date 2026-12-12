"use client";

import NextImage from "next/image";
import { NightfallMark } from "@/app/nightfall-mark";
import IconActionButton from "@/app/icon-action-button";
import { ModalDialog } from "@/app/modal-dialog";
import { renderMapPackageToContext } from "@/app/map-scene-renderer";
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { distanceToSegment, fitGridGeometry } from "@/shared/battle-map-geometry.ts";
import { dragFogBlocker, ensureSharedFogPolygon, fogBlockerHandleAtPoint } from "@/shared/fog-of-war.ts";
import { cloneMapPackage, createMapPackageForImage, type MapImage, type MapPackage } from "@/shared/map-package";
import type { CommandName, CommandPayload, CommandResponse } from "@/shared/contracts";
import {
  mapNoteAt,
  mapThumbnailUrl,
  snapMapPoint,
} from "@/shared/map-workshop-domain.ts";
import {
  moveSpatialPoint,
  nearestSpatialItem,
  spatialCoordinateAnnouncement,
  spatialKeyboardIntent,
} from "@/shared/spatial-keyboard";

type Props = {
  activeMapPackage: MapPackage | null;
  draftMapPackage: MapPackage | null;
  mapImages: MapImage[];
  sidebarDetails?: ReactNode;
  onCommand: <Name extends CommandName>(name: Name, extra: CommandPayload<Name>) => Promise<CommandResponse>;
  onClose: () => void;
};

type Tool = "select" | "label" | "note" | "fog-add" | "vision-wall" | "vision-door" | "vision-circle";
type Point = { x: number; y: number };
type WallDrag = { pointerId: number; start: Point; kind: "vision-wall" | "vision-door" };
type FogVertexDrag = { pointerId: number; index: number; before: MapPackage };
type FogCircleDrag = { pointerId: number; center: Point };
type SelectedAnnotation = { kind: "label" | "note"; id: string };
type SelectedFogBlocker = { kind: "wall" | "door" | "circle"; id: string };
type FogBlockerTarget = SelectedFogBlocker & { handle: "start" | "end" | "body" | "radius" };
type FogBlockerDrag = { pointerId: number; target: FogBlockerTarget; start: Point; before: MapPackage };
type KeyboardAnchor = { tool: "vision-wall" | "vision-door" | "vision-circle"; point: Point };
type PendingLabel = { labelId: string | null; location: Point; leftPercent: number; topPercent: number; controlsBelow: boolean; fontSize: number };
type PendingNote = { noteId: string | null; location: Point; leftPercent: number; topPercent: number; controlsBelow: boolean; horizontalAlign: "left" | "center" | "right"; markerSize: number };

const HISTORY_LIMIT = 50;

function WorkshopHistoryIcon({ direction }: { direction: "undo" | "redo" }) {
  const path = direction === "undo"
    ? "M7 5 3.5 8.5 7 12M3.5 8.5H12a4.5 4.5 0 0 1 0 9h-3"
    : "M13 5l3.5 3.5L13 12M16.5 8.5H8a4.5 4.5 0 0 0 0 9h3";
  return <svg className="ui-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function WorkshopToolIcon({ tool }: { tool: "select" | "label" | "note" | "fog-add" | "fog-remove" | "vision-wall" | "vision-door" | "vision-circle" }) {
  if (tool === "select") return <svg className="ui-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2.8 15.8 10l-5.1 1.2-2.4 5.3z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>;
  if (tool === "fog-add") return <svg className="ui-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 15.5 8.5 4.5 16.5 13M13.5 5v6M10.5 8h6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  if (tool === "fog-remove") return <svg className="ui-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 15.5 8.5 4.5 16.5 13M10.5 8h6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  if (tool === "vision-wall") return <svg className="ui-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 15.5 17 4.5M3 15.5h.01M17 4.5h.01" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
  if (tool === "vision-door") return <svg className="ui-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 17V3h10v14M8 16V6l5-1v11M11.2 10.6h.01" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  if (tool === "label") return <svg className="ui-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5.5h14M10 5.5v10M6.5 15.5h7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;
  if (tool === "note") return <svg className="ui-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 3.5h12v9l-4 4H4zM12 16.5v-4h4M7 7h6M7 10h4" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  return <svg className="ui-icon" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>;
}

function WorkshopActionIcon({ action }: { action: "discard" | "apply" | "return" }) {
  const path = action === "discard"
    ? "M5 5l10 10M15 5 5 15"
    : action === "apply"
      ? "M4.5 10.2 8.2 14l7.3-8"
      : "M8 4 2.5 10 8 16M3 10h14";
  return <svg className="ui-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function loadImage(path: string): Promise<[string, HTMLImageElement] | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve([path, image]);
    image.onerror = () => resolve(null);
    image.src = path;
  });
}

function canvasPoint(canvas: HTMLCanvasElement, map: MapPackage, clientX: number, clientY: number): Point {
  const rect = canvas.getBoundingClientRect();
  const geometry = fitGridGeometry(map.width, map.height, rect.width, rect.height);
  return {
    x: Math.max(0, Math.min(map.width, (clientX - rect.left - geometry.offsetX) / geometry.cellSize)),
    y: Math.max(0, Math.min(map.height, (clientY - rect.top - geometry.offsetY) / geometry.cellSize)),
  };
}

function freeFogPoint(point: Point): Point {
  return { x: Math.round(point.x * 100) / 100, y: Math.round(point.y * 100) / 100 };
}

function labelAt(canvas: HTMLCanvasElement, map: MapPackage, point: Point) {
  const context = canvas.getContext("2d");
  const rect = canvas.getBoundingClientRect();
  const geometry = fitGridGeometry(map.width, map.height, rect.width, rect.height);
  const cellWidth = geometry.cellSize;
  const cellHeight = geometry.cellSize;
  if (!context || cellWidth <= 0 || cellHeight <= 0) return null;
  context.save();
  context.font = `700 ${Math.max(11, cellWidth * 0.24)}px ui-sans-serif, system-ui`;
  const match = [...map.labels].reverse().find((label) => {
    const halfWidth = (context.measureText(label.text).width + 18) / cellWidth / 2;
    const halfHeight = 14 / cellHeight;
    return Math.abs(point.x - label.x) <= halfWidth && Math.abs(point.y - label.y) <= halfHeight;
  }) ?? null;
  context.restore();
  return match;
}

export default function MapWorkshop({ activeMapPackage, draftMapPackage, mapImages, sidebarDetails, onCommand, onClose }: Props) {
  const initial = useMemo(() => cloneMapPackage(draftMapPackage ?? activeMapPackage ?? createMapPackageForImage(mapImages[0])), [activeMapPackage, draftMapPackage, mapImages]);
  const [map, setMap] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [tool, setTool] = useState<Tool>("select");
  const [selectedAnnotation, setSelectedAnnotation] = useState<SelectedAnnotation | null>(null);
  const [labelText, setLabelText] = useState("");
  const [labelVisibility, setLabelVisibility] = useState<"dm" | "everyone">("everyone");
  const [pendingLabel, setPendingLabel] = useState<PendingLabel | null>(null);
  const [noteText, setNoteText] = useState("");
  const [pendingNote, setPendingNote] = useState<PendingNote | null>(null);
  const savedDraftRef = useRef(JSON.stringify(initial));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [baseMapChooserOpen, setBaseMapChooserOpen] = useState(false);
  const [images, setImages] = useState<Map<string, HTMLImageElement>>(new Map());
  const [wallPreview, setWallPreview] = useState<{ start: Point; end: Point } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelEditorRef = useRef<HTMLInputElement>(null);
  const noteEditorRef = useRef<HTMLTextAreaElement>(null);
  const wallDragRef = useRef<WallDrag | null>(null);
  const fogVertexDragRef = useRef<FogVertexDrag | null>(null);
  const fogCircleDragRef = useRef<FogCircleDrag | null>(null);
  const fogBlockerDragRef = useRef<FogBlockerDrag | null>(null);
  const undoRef = useRef<MapPackage[]>([]);
  const redoRef = useRef<MapPackage[]>([]);
  const [historyCounts, setHistoryCounts] = useState({ undo: 0, redo: 0 });
  const [selectedFogVertex, setSelectedFogVertex] = useState<number | null>(null);
  const [selectedFogBlocker, setSelectedFogBlocker] = useState<SelectedFogBlocker | null>(null);
  const [fogCirclePreview, setFogCirclePreview] = useState<{ center: Point; radius: number } | null>(null);
  const [exitPrompt, setExitPrompt] = useState<"discard" | "return" | null>(null);
  const [keyboardCursor, setKeyboardCursor] = useState<Point | null>(null);
  const [keyboardAnchor, setKeyboardAnchor] = useState<KeyboardAnchor | null>(null);
  const [keyboardGrabBefore, setKeyboardGrabBefore] = useState<MapPackage | null>(null);
  const [keyboardStatus, setKeyboardStatus] = useState("");

  const selectedLabel = selectedAnnotation?.kind === "label" ? map.labels.find((label) => label.id === selectedAnnotation.id) ?? null : null;
  const selectedNote = selectedAnnotation?.kind === "note" ? map.notes.find((note) => note.id === selectedAnnotation.id) ?? null : null;
  const selectedFogDoor = selectedFogBlocker?.kind === "door" ? map.fog.doors.find((door) => door.id === selectedFogBlocker.id) ?? null : null;
  const selectedFogWall = selectedFogBlocker?.kind === "wall" ? map.fog.walls.find((wall) => wall.id === selectedFogBlocker.id) ?? null : null;
  const selectedFogCircle = selectedFogBlocker?.kind === "circle" ? map.fog.circles.find((circle) => circle.id === selectedFogBlocker.id) ?? null : null;
  const baseMap = mapImages.find((image) => image.id === map.id) ?? mapImages[0];
  const availableMapImages = mapImages.filter((image) => image.active);
  const assetPaths = useMemo(() => [map.visual.assetUrl], [map.visual.assetUrl]);

  useEffect(() => {
    if (pendingLabel) labelEditorRef.current?.focus();
    else if (pendingNote) noteEditorRef.current?.focus();
  }, [pendingLabel, pendingNote]);

  useEffect(() => {
    let disposed = false;
    queueMicrotask(() => { if (!disposed) setImages(new Map()); });
    void Promise.all(assetPaths.map(loadImage)).then((entries) => {
      if (!disposed) setImages(new Map(entries.filter((entry): entry is [string, HTMLImageElement] => entry !== null)));
    });
    return () => { disposed = true; };
  }, [assetPaths]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect(); const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr)); const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const context = canvas.getContext("2d"); if (!context) return;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);
    context.fillStyle = "#242622"; context.fillRect(0, 0, rect.width, rect.height);
    const geometry = fitGridGeometry(map.width, map.height, rect.width, rect.height);
    const cellWidth = geometry.cellSize; const cellHeight = geometry.cellSize;
    const screenX = (x: number) => geometry.offsetX + x * cellWidth;
    const screenY = (y: number) => geometry.offsetY + y * cellHeight;
    const renderedMap = {
      ...map,
      labels: pendingLabel?.labelId ? map.labels.filter((label) => label.id !== pendingLabel.labelId) : map.labels,
      notes: pendingNote?.noteId ? map.notes.filter((note) => note.id !== pendingNote.noteId) : map.notes,
    };
    renderMapPackageToContext(context, renderedMap, images, cellWidth, cellHeight, geometry.offsetX, geometry.offsetY, true);
    context.strokeStyle = "rgba(241, 229, 198, 0.2)"; context.lineWidth = 1;
    for (let x = 0; x <= map.width; x += 1) { context.beginPath(); context.moveTo(screenX(x), geometry.offsetY); context.lineTo(screenX(x), geometry.offsetY + map.height * cellHeight); context.stroke(); }
    for (let y = 0; y <= map.height; y += 1) { context.beginPath(); context.moveTo(geometry.offsetX, screenY(y)); context.lineTo(geometry.offsetX + map.width * cellWidth, screenY(y)); context.stroke(); }
    if (map.fog.mode === "shared") {
      context.save();
      context.beginPath();
      map.fog.sharedPolygon.forEach((point, index) => index ? context.lineTo(screenX(point.x), screenY(point.y)) : context.moveTo(screenX(point.x), screenY(point.y)));
      context.closePath(); context.fillStyle = "rgba(9, 10, 14, 0.62)"; context.fill();
      context.strokeStyle = "#b79cff"; context.lineWidth = 2; context.setLineDash([7, 5]); context.stroke(); context.setLineDash([]);
      map.fog.sharedPolygon.forEach((point, index) => {
        context.beginPath(); context.arc(screenX(point.x), screenY(point.y), index === selectedFogVertex ? 7 : 5, 0, Math.PI * 2);
        context.fillStyle = index === selectedFogVertex ? "#f5c65c" : "#d5c8ff"; context.fill(); context.strokeStyle = "#292136"; context.stroke();
      });
      context.restore();
    }
    if (map.fog.mode === "dynamic") {
      context.save(); context.lineWidth = 3;
      for (const wall of map.fog.walls) {
        context.strokeStyle = selectedFogBlocker?.kind === "wall" && selectedFogBlocker.id === wall.id ? "#f5c65c" : "#b79cff";
        context.beginPath(); context.moveTo(screenX(wall.x1), screenY(wall.y1)); context.lineTo(screenX(wall.x2), screenY(wall.y2)); context.stroke();
        if (selectedFogBlocker?.kind === "wall" && selectedFogBlocker.id === wall.id) for (const point of [{ x: wall.x1, y: wall.y1 }, { x: wall.x2, y: wall.y2 }]) { context.fillStyle = "#fff2bd"; context.beginPath(); context.arc(screenX(point.x), screenY(point.y), 6, 0, Math.PI * 2); context.fill(); }
      }
      for (const door of map.fog.doors) {
        context.strokeStyle = selectedFogBlocker?.kind === "door" && selectedFogBlocker.id === door.id ? "#f5c65c" : door.open ? "#70c897" : "#ef9f68";
        context.setLineDash(door.open ? [5, 5] : []); context.beginPath(); context.moveTo(screenX(door.x1), screenY(door.y1)); context.lineTo(screenX(door.x2), screenY(door.y2)); context.stroke(); context.setLineDash([]);
        if (selectedFogBlocker?.kind === "door" && selectedFogBlocker.id === door.id) for (const point of [{ x: door.x1, y: door.y1 }, { x: door.x2, y: door.y2 }]) { context.fillStyle = "#fff2bd"; context.beginPath(); context.arc(screenX(point.x), screenY(point.y), 6, 0, Math.PI * 2); context.fill(); }
      }
      for (const circle of map.fog.circles) {
        context.strokeStyle = selectedFogBlocker?.kind === "circle" && selectedFogBlocker.id === circle.id ? "#f5c65c" : "#b79cff";
        context.beginPath(); context.ellipse(screenX(circle.x), screenY(circle.y), circle.radius * cellWidth, circle.radius * cellHeight, 0, 0, Math.PI * 2); context.stroke();
        if (selectedFogBlocker?.kind === "circle" && selectedFogBlocker.id === circle.id) {
          context.fillStyle = "#fff2bd";
          for (const point of [{ x: circle.x, y: circle.y }, { x: circle.x + circle.radius, y: circle.y }]) { context.beginPath(); context.arc(screenX(point.x), screenY(point.y), 6, 0, Math.PI * 2); context.fill(); }
        }
      }
      if (fogCirclePreview) { context.strokeStyle = "#f5c65c"; context.setLineDash([7, 5]); context.beginPath(); context.arc(screenX(fogCirclePreview.center.x), screenY(fogCirclePreview.center.y), fogCirclePreview.radius * cellWidth, 0, Math.PI * 2); context.stroke(); }
      context.restore();
    }
    if (selectedLabel && selectedLabel.id !== pendingLabel?.labelId) {
      context.save();
      context.font = `700 ${Math.max(11, cellWidth * 0.24)}px ui-sans-serif, system-ui`;
      const width = context.measureText(selectedLabel.text).width + 22;
      context.strokeStyle = "#f5c65c"; context.lineWidth = 2; context.setLineDash([8, 5]);
      context.strokeRect(screenX(selectedLabel.x) - width / 2, screenY(selectedLabel.y) - 15, width, 30);
      context.restore();
    }
    if (selectedNote && selectedNote.id !== pendingNote?.noteId) {
      context.save();
      context.strokeStyle = "#f5c65c"; context.lineWidth = 2; context.setLineDash([8, 5]);
      context.beginPath(); context.arc(screenX(selectedNote.x), screenY(selectedNote.y), Math.max(12, cellWidth * 0.3), 0, Math.PI * 2); context.stroke();
      context.restore();
    }
    if (keyboardCursor) {
      const x = screenX(keyboardCursor.x); const y = screenY(keyboardCursor.y);
      const radius = Math.max(8, Math.min(cellWidth, cellHeight) * 0.28);
      context.save(); context.fillStyle = "rgba(22, 18, 12, 0.72)"; context.strokeStyle = "#fff2bd"; context.lineWidth = 2; context.setLineDash([4, 3]);
      context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2); context.fill(); context.stroke(); context.setLineDash([]);
      context.beginPath(); context.moveTo(x - radius - 5, y); context.lineTo(x + radius + 5, y); context.moveTo(x, y - radius - 5); context.lineTo(x, y + radius + 5); context.stroke(); context.restore();
    }
    if (wallPreview) {
      context.strokeStyle = "#f5c65c"; context.lineWidth = 3; context.setLineDash([7, 5]);
      context.beginPath(); context.moveTo(screenX(wallPreview.start.x), screenY(wallPreview.start.y)); context.lineTo(screenX(wallPreview.end.x), screenY(wallPreview.end.y)); context.stroke(); context.setLineDash([]);
    }
  }, [fogCirclePreview, images, keyboardCursor, map, pendingLabel, pendingNote, selectedFogBlocker, selectedFogVertex, selectedLabel, selectedNote, wallPreview]);

  useEffect(() => {
    draw();
    const canvas = canvasRef.current;
    if (!canvas) return;
    let frameId = 0;
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(() => draw());
    });
    observer.observe(canvas.parentElement ?? canvas);
    return () => { observer.disconnect(); window.cancelAnimationFrame(frameId); };
  }, [draw]);

  const remember = (before: MapPackage) => {
    undoRef.current = [...undoRef.current.slice(-(HISTORY_LIMIT - 1)), cloneMapPackage(before)]; redoRef.current = []; setHistoryCounts({ undo: undoRef.current.length, redo: 0 });
  };
  const commit = (update: (current: MapPackage) => MapPackage) => setMap((current) => { const next = update(current); remember(current); setDirty(true); return next; });
  const replaceDraft = (next: MapPackage, changed: boolean, saved = true) => {
    const copy = cloneMapPackage(next);
    setMap(copy); setDirty(changed); setSelectedAnnotation(null); setSelectedFogVertex(null); setSelectedFogBlocker(null); setBaseMapChooserOpen(false); setTool("select"); undoRef.current = []; redoRef.current = []; setHistoryCounts({ undo: 0, redo: 0 });
    if (saved) savedDraftRef.current = JSON.stringify(copy);
  };
  const undo = useCallback(() => {
    const previous = undoRef.current.pop(); if (!previous) return;
    redoRef.current.push(cloneMapPackage(map)); setMap(previous); setDirty(true); setSelectedAnnotation(null); setHistoryCounts({ undo: undoRef.current.length, redo: redoRef.current.length });
  }, [map]);
  const redo = useCallback(() => {
    const next = redoRef.current.pop(); if (!next) return;
    undoRef.current.push(cloneMapPackage(map)); setMap(next); setDirty(true); setSelectedAnnotation(null); setHistoryCounts({ undo: undoRef.current.length, redo: redoRef.current.length });
  }, [map]);

  useEffect(() => {
    const onHistoryShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || target?.closest("input, textarea, select")) return;
      const key = event.key.toLocaleLowerCase();
      const modifier = event.metaKey || event.ctrlKey;
      const wantsUndo = modifier && key === "z" && !event.shiftKey;
      const wantsRedo = (modifier && key === "z" && event.shiftKey) || (event.ctrlKey && !event.metaKey && key === "y");
      if (wantsUndo && historyCounts.undo > 0) { event.preventDefault(); undo(); }
      else if (wantsRedo && historyCounts.redo > 0) { event.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onHistoryShortcut);
    return () => window.removeEventListener("keydown", onHistoryShortcut);
  }, [historyCounts.redo, historyCounts.undo, redo, undo]);

  const runCommand = async <Name extends CommandName>(name: Name, extra: CommandPayload<Name>, success: string) => {
    setBusy(true); setMessage("");
    try { const result = await onCommand(name, extra); setMessage(success); return result; }
    catch (error) { setMessage(error instanceof Error ? error.message : "The map action was rejected."); return null; }
    finally { setBusy(false); }
  };

  const chooseScene = (image: MapImage) => {
    if (image.id === map.id) return;
    const hasUnsavedDraftWork = savedDraftRef.current !== JSON.stringify(map);
    if (hasUnsavedDraftWork && !window.confirm("Change the base map? Your current changes have not been saved to the encounter draft and will be lost. Save the draft first if you want to keep its vision walls, doors, blockers, labels, and notes.")) return;
    const next = createMapPackageForImage(image); replaceDraft(next, true, false);
    setMessage(`Loaded “${next.name}” as a private draft.`);
  };

  const beginLabelAt = (canvas: HTMLCanvasElement, location: Point, label: MapPackage["labels"][number] | null = null) => {
    const rect = canvas.getBoundingClientRect();
    const geometry = fitGridGeometry(map.width, map.height, rect.width, rect.height);
    const leftPercent = rect.width > 0 ? ((geometry.offsetX + location.x * geometry.cellSize) / rect.width) * 100 : 50;
    const topPercent = rect.height > 0 ? ((geometry.offsetY + location.y * geometry.cellSize) / rect.height) * 100 : 50;
    setLabelText(label?.text ?? "");
    setPendingNote(null);
    setNoteText("");
    if (label) { setLabelVisibility(label.visibility); setSelectedAnnotation({ kind: "label", id: label.id }); }
    setPendingLabel({ labelId: label?.id ?? null, location, leftPercent, topPercent, controlsBelow: topPercent < 14, fontSize: Math.max(11, geometry.cellSize * 0.24) });
    setKeyboardStatus(`${label ? "Edit" : "Type"} the label at ${spatialCoordinateAnnouncement(location)}, then press Enter. Escape cancels.`);
  };

  const cancelPendingLabel = () => {
    setPendingLabel(null);
    setLabelText("");
    setKeyboardStatus("Label entry cancelled. The private draft was not changed.");
  };

  const finishPendingLabel = () => {
    if (!pendingLabel) return false;
    const text = labelText.trim().slice(0, 120);
    if (!text) { setKeyboardStatus("Enter label text, or press Escape to cancel."); return false; }
    const existing = pendingLabel.labelId ? map.labels.find((label) => label.id === pendingLabel.labelId) ?? null : null;
    if (existing && existing.text === text && existing.visibility === labelVisibility) {
      setPendingLabel(null); setLabelText(""); setKeyboardStatus("Label editing finished without changes."); return true;
    }
    const id = existing?.id ?? crypto.randomUUID();
    commit((current) => ({ ...current, labels: existing
      ? current.labels.map((label) => label.id === existing.id ? { ...label, text, visibility: labelVisibility } : label)
      : [...current.labels, { id, ...pendingLabel.location, text, visibility: labelVisibility }] }));
    setSelectedAnnotation({ kind: "label", id });
    setPendingLabel(null);
    setLabelText("");
    setKeyboardStatus(`Label created at ${spatialCoordinateAnnouncement(pendingLabel.location)}. The label tool remains active.`);
    return true;
  };

  const beginNoteAt = (canvas: HTMLCanvasElement, location: Point, note: MapPackage["notes"][number] | null = null) => {
    const rect = canvas.getBoundingClientRect();
    const geometry = fitGridGeometry(map.width, map.height, rect.width, rect.height);
    const leftPercent = rect.width > 0 ? ((geometry.offsetX + location.x * geometry.cellSize) / rect.width) * 100 : 50;
    const topPercent = rect.height > 0 ? ((geometry.offsetY + location.y * geometry.cellSize) / rect.height) * 100 : 50;
    setPendingLabel(null);
    setLabelText("");
    setNoteText(note?.text ?? "");
    if (note) setSelectedAnnotation({ kind: "note", id: note.id });
    setPendingNote({
      noteId: note?.id ?? null,
      location,
      leftPercent,
      topPercent,
      controlsBelow: topPercent < 24,
      horizontalAlign: leftPercent < 18 ? "left" : leftPercent > 82 ? "right" : "center",
      markerSize: Math.max(16, geometry.cellSize * 0.44),
    });
    setKeyboardStatus(`${note ? "Edit" : "Type"} the private DM note at ${spatialCoordinateAnnouncement(location)}. Enter saves; Shift plus Enter adds a line; Escape cancels.`);
  };

  const cancelPendingNote = () => {
    setPendingNote(null);
    setNoteText("");
    setKeyboardStatus("DM note entry cancelled. The private draft was not changed.");
  };

  const finishPendingNote = () => {
    if (!pendingNote) return false;
    const text = noteText.trim().slice(0, 500);
    if (!text) { setKeyboardStatus("Enter DM note text, or press Escape to cancel."); return false; }
    const existing = pendingNote.noteId ? map.notes.find((note) => note.id === pendingNote.noteId) ?? null : null;
    if (existing && existing.text === text) {
      setPendingNote(null); setNoteText(""); setKeyboardStatus("DM note editing finished without changes."); return true;
    }
    const id = existing?.id ?? crypto.randomUUID();
    commit((current) => ({ ...current, notes: existing
      ? current.notes.map((note) => note.id === existing.id ? { ...note, text } : note)
      : [...current.notes, { id, ...pendingNote.location, text }] }));
    setSelectedAnnotation({ kind: "note", id });
    setPendingNote(null);
    setNoteText("");
    setKeyboardStatus(`DM note saved at ${spatialCoordinateAnnouncement(pendingNote.location)}. The note tool remains active.`);
    return true;
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    setKeyboardCursor(null);
    const point = canvasPoint(event.currentTarget, map, event.clientX, event.clientY);
    if (tool === "select" && map.fog.mode === "shared") {
      const index = map.fog.sharedPolygon.reduce((best, vertex, current) => Math.hypot(point.x - vertex.x, point.y - vertex.y) < Math.hypot(point.x - map.fog.sharedPolygon[best].x, point.y - map.fog.sharedPolygon[best].y) ? current : best, 0);
      if (Math.hypot(point.x - map.fog.sharedPolygon[index].x, point.y - map.fog.sharedPolygon[index].y) <= 0.7) {
        setSelectedFogVertex(index); fogVertexDragRef.current = { pointerId: event.pointerId, index, before: cloneMapPackage(map) }; event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }
    }
    if (tool === "fog-add" && map.fog.mode === "shared") {
      const snapped = snapMapPoint(point);
      let insertAfter = 0; let closest = Infinity;
      map.fog.sharedPolygon.forEach((start, index) => {
        const end = map.fog.sharedPolygon[(index + 1) % map.fog.sharedPolygon.length]; const distance = distanceToSegment(snapped, start, end);
        if (distance < closest) { closest = distance; insertAfter = index; }
      });
      commit((current) => ({ ...current, fog: { ...current.fog, sharedPolygon: [...current.fog.sharedPolygon.slice(0, insertAfter + 1), snapped, ...current.fog.sharedPolygon.slice(insertAfter + 1)] } }));
      setSelectedFogVertex(insertAfter + 1); setTool("select"); return;
    }
    if (tool === "select" && map.fog.mode === "dynamic") {
      const tolerance = Math.max(0.2, 10 / (event.currentTarget.getBoundingClientRect().width / map.width));
      const target = fogBlockerHandleAtPoint(map.fog, point, tolerance, selectedFogBlocker) as FogBlockerTarget | null;
      setSelectedFogBlocker(target ? { kind: target.kind, id: target.id } : null);
      if (target) {
        fogBlockerDragRef.current = { pointerId: event.pointerId, target, start: freeFogPoint(point), before: cloneMapPackage(map) };
        event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }
    }
    if ((tool === "vision-wall" || tool === "vision-door") && map.fog.mode === "dynamic") {
      const start = freeFogPoint(point); wallDragRef.current = { pointerId: event.pointerId, start, kind: tool }; setWallPreview({ start, end: start }); event.currentTarget.setPointerCapture(event.pointerId); return;
    }
    if (tool === "vision-circle" && map.fog.mode === "dynamic") {
      const center = freeFogPoint(point); fogCircleDragRef.current = { pointerId: event.pointerId, center }; setFogCirclePreview({ center, radius: 0.25 }); event.currentTarget.setPointerCapture(event.pointerId); return;
    }
    if (tool === "select") {
      const note = mapNoteAt(map, point);
      const label = note ? null : labelAt(event.currentTarget, map, point);
      if (note || label) {
        if (label) { event.preventDefault(); beginLabelAt(event.currentTarget, { x: label.x, y: label.y }, label); }
        else { event.preventDefault(); beginNoteAt(event.currentTarget, { x: note!.x, y: note!.y }, note); }
        return;
      }
      setSelectedAnnotation(null);
      return;
    }
    const location = snapMapPoint(point);
    if (tool === "label") {
      const label = labelAt(event.currentTarget, map, point);
      event.preventDefault();
      beginLabelAt(event.currentTarget, label ? { x: label.x, y: label.y } : location, label);
      return;
    }
    if (tool === "note") {
      const note = mapNoteAt(map, point);
      event.preventDefault();
      beginNoteAt(event.currentTarget, note ? { x: note.x, y: note.y } : location, note);
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const point = canvasPoint(event.currentTarget, map, event.clientX, event.clientY);
    const fogBlockerDrag = fogBlockerDragRef.current;
    if (fogBlockerDrag?.pointerId === event.pointerId) setMap((current) => ({ ...current, fog: dragFogBlocker(fogBlockerDrag.before.fog, fogBlockerDrag.target, fogBlockerDrag.start, freeFogPoint(point), current.width, current.height) }));
    const fogVertexDrag = fogVertexDragRef.current;
    if (fogVertexDrag?.pointerId === event.pointerId) {
      const next = snapMapPoint(point); setMap((current) => ({ ...current, fog: { ...current.fog, sharedPolygon: current.fog.sharedPolygon.map((vertex, index) => index === fogVertexDrag.index ? next : vertex) } }));
    }
    const fogCircleDrag = fogCircleDragRef.current;
    if (fogCircleDrag?.pointerId === event.pointerId) setFogCirclePreview({ center: fogCircleDrag.center, radius: Math.max(0.25, Math.hypot(point.x - fogCircleDrag.center.x, point.y - fogCircleDrag.center.y)) });
    const wallDrag = wallDragRef.current;
    if (wallDrag?.pointerId === event.pointerId) setWallPreview({ start: wallDrag.start, end: freeFogPoint(point) });
  };

  const finishPointer = (event: PointerEvent<HTMLCanvasElement>) => {
    const fogBlockerDrag = fogBlockerDragRef.current;
    if (fogBlockerDrag?.pointerId === event.pointerId) {
      fogBlockerDragRef.current = null;
      if (JSON.stringify(fogBlockerDrag.before.fog) !== JSON.stringify(map.fog)) { remember(fogBlockerDrag.before); setDirty(true); }
    }
    const fogVertexDrag = fogVertexDragRef.current;
    if (fogVertexDrag?.pointerId === event.pointerId) { remember(fogVertexDrag.before); setDirty(true); fogVertexDragRef.current = null; }
    const fogCircleDrag = fogCircleDragRef.current;
    if (fogCircleDrag?.pointerId === event.pointerId) {
      const radius = fogCirclePreview?.radius ?? 0; fogCircleDragRef.current = null; setFogCirclePreview(null);
      if (radius >= 0.25) { const id = crypto.randomUUID(); commit((current) => ({ ...current, fog: { ...current.fog, circles: [...current.fog.circles, { id, x: fogCircleDrag.center.x, y: fogCircleDrag.center.y, radius: Math.round(radius * 20) / 20 }] } })); setSelectedFogBlocker({ kind: "circle", id }); setTool("select"); }
    }
    const wallDrag = wallDragRef.current;
    if (wallDrag?.pointerId === event.pointerId) {
      const rawEnd = canvasPoint(event.currentTarget, map, event.clientX, event.clientY); const end = freeFogPoint(rawEnd); wallDragRef.current = null; setWallPreview(null);
      if (end.x !== wallDrag.start.x || end.y !== wallDrag.start.y) {
        const id = crypto.randomUUID();
        commit((current) => ({ ...current, fog: { ...current.fog, [wallDrag.kind === "vision-door" ? "doors" : "walls"]: [...current.fog[wallDrag.kind === "vision-door" ? "doors" : "walls"], { id, x1: wallDrag.start.x, y1: wallDrag.start.y, x2: end.x, y2: end.y, ...(wallDrag.kind === "vision-door" ? { open: false } : {}) }] } }));
        setSelectedFogBlocker({ kind: wallDrag.kind === "vision-door" ? "door" : "wall", id }); setTool("select");
      }
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const deleteObject = (collection: "walls" | "portals" | "labels" | "notes", id: string) => {
    commit((current) => ({ ...current, [collection]: current[collection].filter((item) => item.id !== id) }));
    if (selectedAnnotation?.id === id) setSelectedAnnotation(null);
    if (pendingLabel?.labelId === id) { setPendingLabel(null); setLabelText(""); }
    if (pendingNote?.noteId === id) { setPendingNote(null); setNoteText(""); }
  };
  const deleteSelectedAnnotation = () => {
    if (!selectedAnnotation) return;
    deleteObject(selectedAnnotation.kind === "label" ? "labels" : "notes", selectedAnnotation.id);
  };
  const setFogMode = (mode: MapPackage["fog"]["mode"]) => {
    commit((current) => ({ ...current, fog: { ...current.fog, mode, sharedPolygon: mode === "shared" ? ensureSharedFogPolygon(current.fog.sharedPolygon, current.width, current.height) : current.fog.sharedPolygon } }));
    setSelectedFogVertex(null); setSelectedFogBlocker(null); setTool("select");
  };
  const resetSharedFog = () => {
    if (!window.confirm("Reset shared fog? This replaces the current fog boundary with the default eight corners. Your custom corner positions will be lost.")) return;
    commit((current) => ({ ...current, fog: { ...current.fog, sharedPolygon: ensureSharedFogPolygon([{ x: 0, y: 0 }, { x: current.width, y: 0 }, { x: current.width, y: current.height }, { x: 0, y: current.height }], current.width, current.height) } }));
    setSelectedFogVertex(0); setTool("select");
  };
  const deleteSelectedFogItem = () => {
    if (map.fog.mode === "shared" && selectedFogVertex !== null && map.fog.sharedPolygon.length > 3) {
      commit((current) => ({ ...current, fog: { ...current.fog, sharedPolygon: current.fog.sharedPolygon.filter((_, index) => index !== selectedFogVertex) } })); setSelectedFogVertex(null); return;
    }
    if (!selectedFogBlocker) return;
    const collection = selectedFogBlocker.kind === "circle" ? "circles" : selectedFogBlocker.kind === "door" ? "doors" : "walls";
    commit((current) => ({ ...current, fog: { ...current.fog, [collection]: current.fog[collection].filter((item) => item.id !== selectedFogBlocker.id) } })); setSelectedFogBlocker(null);
  };
  const toggleSelectedVisionDoor = () => {
    if (selectedFogBlocker?.kind !== "door") return;
    commit((current) => ({ ...current, fog: { ...current.fog, doors: current.fog.doors.map((door) => door.id === selectedFogBlocker.id ? { ...door, open: !door.open } : door) } }));
  };

  const selectAtKeyboardCursor = (point: Point, canvas: HTMLCanvasElement) => {
    setSelectedAnnotation(null); setSelectedFogVertex(null); setSelectedFogBlocker(null);
    if (map.fog.mode === "shared") {
      const vertex = nearestSpatialItem(point, map.fog.sharedPolygon.map((item, index) => ({ ...item, id: String(index) })), 0.8);
      if (vertex) { const index = Number(vertex.id); setSelectedFogVertex(index); setKeyboardCursor(map.fog.sharedPolygon[index]); setKeyboardStatus(`Fog corner ${index + 1} selected. Press Space to grab it, or Delete to remove it.`); return; }
    }
    if (map.fog.mode === "dynamic") {
      const target = fogBlockerHandleAtPoint(map.fog, point, 0.55, selectedFogBlocker) as FogBlockerTarget | null;
      if (target) { setSelectedFogBlocker({ kind: target.kind, id: target.id }); setKeyboardStatus(`${target.kind} selected. Press Space to grab it; use the geometry fields for endpoints or radius.`); return; }
    }
    const note = mapNoteAt(map, point);
    const label = note ? null : labelAt(canvas, map, point);
    if (note) {
      beginNoteAt(canvas, { x: note.x, y: note.y }, note);
      return;
    }
    if (label) {
      setSelectedAnnotation({ kind: "label", id: label.id });
      setKeyboardStatus(`Label ${label.text.slice(0, 40)} selected. Press Space to grab it, or Delete to remove it.`);
      return;
    }
    setKeyboardStatus(`No editable object is at ${spatialCoordinateAnnouncement(point)}.`);
  };

  const moveKeyboardSelection = (dx: number, dy: number) => {
    setMap((current) => {
      if (selectedAnnotation) {
        const collection = selectedAnnotation.kind === "label" ? "labels" : "notes";
        return { ...current, [collection]: current[collection].map((item) => item.id === selectedAnnotation.id ? {
          ...item,
          x: Math.max(0, Math.min(current.width, item.x + dx)),
          y: Math.max(0, Math.min(current.height, item.y + dy)),
        } : item) };
      }
      if (selectedFogVertex !== null) {
        return { ...current, fog: { ...current.fog, sharedPolygon: current.fog.sharedPolygon.map((item, index) => index === selectedFogVertex ? {
          x: Math.max(0, Math.min(current.width, item.x + dx)),
          y: Math.max(0, Math.min(current.height, item.y + dy)),
        } : item) } };
      }
      if (!selectedFogBlocker) return current;
      if (selectedFogBlocker.kind === "circle") {
        return { ...current, fog: { ...current.fog, circles: current.fog.circles.map((circle) => circle.id === selectedFogBlocker.id ? {
          ...circle,
          x: Math.max(circle.radius, Math.min(current.width - circle.radius, circle.x + dx)),
          y: Math.max(circle.radius, Math.min(current.height - circle.radius, circle.y + dy)),
        } : circle) } };
      }
      const collection = selectedFogBlocker.kind === "door" ? "doors" : "walls";
      return { ...current, fog: { ...current.fog, [collection]: current.fog[collection].map((line) => {
        if (line.id !== selectedFogBlocker.id) return line;
        const boundedDx = Math.max(-Math.min(line.x1, line.x2), Math.min(current.width - Math.max(line.x1, line.x2), dx));
        const boundedDy = Math.max(-Math.min(line.y1, line.y2), Math.min(current.height - Math.max(line.y1, line.y2), dy));
        return { ...line, x1: line.x1 + boundedDx, y1: line.y1 + boundedDy, x2: line.x2 + boundedDx, y2: line.y2 + boundedDy };
      }) } };
    });
  };

  const finishKeyboardGrab = (save: boolean) => {
    const before = keyboardGrabBefore;
    if (!before) return;
    if (save) { if (JSON.stringify(before) !== JSON.stringify(map)) { remember(before); setDirty(true); } }
    else setMap(before);
    setKeyboardGrabBefore(null);
    setKeyboardStatus(save ? "Keyboard move saved to the private draft." : "Keyboard move cancelled. The draft was restored.");
  };

  const onCanvasFocus = () => {
    setKeyboardStatus(keyboardCursor
      ? `Workshop keyboard active at ${spatialCoordinateAnnouncement(keyboardCursor)}. Arrow keys move the cursor; Enter activates the current tool; Space grabs or drops a selected object; Escape cancels.`
      : "Workshop keyboard active. Press an arrow key to reveal and move the map cursor, or Enter to use the current tool at the map center.");
  };

  const onCanvasKeyDown = (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
    if (event.metaKey || event.ctrlKey) return;
    const intent = spatialKeyboardIntent(event);
    if (!intent) return;
    const point = keyboardCursor ?? { x: Math.floor(map.width / 2) + 0.5, y: Math.floor(map.height / 2) + 0.5 };
    if (intent.kind === "move") {
      event.preventDefault();
      if (keyboardGrabBefore) {
        moveKeyboardSelection(intent.dx * intent.step, intent.dy * intent.step);
        setKeyboardStatus(`Selected object preview moved ${intent.step} cell${intent.step === 1 ? "" : "s"}. Press Enter or Space to save; Escape cancels.`);
        return;
      }
      const next = moveSpatialPoint(point, intent, { width: map.width, height: map.height });
      setKeyboardCursor(next);
      if (keyboardAnchor?.tool === "vision-circle") setFogCirclePreview({ center: keyboardAnchor.point, radius: Math.max(0.25, Math.hypot(next.x - keyboardAnchor.point.x, next.y - keyboardAnchor.point.y)) });
      else if (keyboardAnchor) setWallPreview({ start: keyboardAnchor.point, end: next });
      setKeyboardStatus(`Workshop cursor at ${spatialCoordinateAnnouncement(next)}.`);
      return;
    }
    if (intent.kind === "grab") {
      event.preventDefault();
      if (keyboardGrabBefore) { finishKeyboardGrab(true); return; }
      if (!selectedAnnotation && selectedFogVertex === null && !selectedFogBlocker) { setKeyboardStatus("Select an editable object before grabbing it."); return; }
      setKeyboardGrabBefore(cloneMapPackage(map));
      setKeyboardStatus("Object grabbed. Arrow keys move it; Shift plus arrows moves five cells; Enter or Space saves; Escape cancels.");
      return;
    }
    if (intent.kind === "cancel") {
      if (!keyboardGrabBefore && !keyboardAnchor) return;
      event.preventDefault();
      if (keyboardGrabBefore) finishKeyboardGrab(false);
      setKeyboardAnchor(null); setWallPreview(null); setFogCirclePreview(null);
      setKeyboardStatus("Keyboard action cancelled. The private draft was not changed.");
      return;
    }
    if (intent.kind === "delete") {
      event.preventDefault();
      if (selectedAnnotation) deleteSelectedAnnotation();
      else deleteSelectedFogItem();
      setKeyboardStatus("Selected object deleted from the private draft. Undo is available.");
      return;
    }
    if (intent.kind === "pan" || intent.kind === "zoom" || intent.kind === "altitude") return;
    if (intent.kind !== "activate") return;
    event.preventDefault();
    if (keyboardGrabBefore) { finishKeyboardGrab(true); return; }
    if (keyboardAnchor) {
      const distance = Math.hypot(point.x - keyboardAnchor.point.x, point.y - keyboardAnchor.point.y);
      if (distance < 0.25) { setKeyboardStatus("Move at least one quarter cell from the anchor before finishing this shape."); return; }
      const id = crypto.randomUUID();
      if (keyboardAnchor.tool === "vision-circle") {
        commit((current) => ({ ...current, fog: { ...current.fog, circles: [...current.fog.circles, { id, x: keyboardAnchor.point.x, y: keyboardAnchor.point.y, radius: Math.round(distance * 20) / 20 }] } }));
        setSelectedFogBlocker({ kind: "circle", id });
      } else {
        const kind = keyboardAnchor.tool === "vision-door" ? "door" : "wall";
        const collection = kind === "door" ? "doors" : "walls";
        commit((current) => ({ ...current, fog: { ...current.fog, [collection]: [...current.fog[collection], { id, x1: keyboardAnchor.point.x, y1: keyboardAnchor.point.y, x2: point.x, y2: point.y, ...(kind === "door" ? { open: false } : {}) }] } }));
        setSelectedFogBlocker({ kind, id });
      }
      setKeyboardAnchor(null); setWallPreview(null); setFogCirclePreview(null); setTool("select");
      setKeyboardStatus("Vision geometry created and selected. Undo is available.");
      return;
    }
    if (tool === "select") { selectAtKeyboardCursor(point, event.currentTarget); return; }
    if (tool === "label") { beginLabelAt(event.currentTarget, snapMapPoint(point)); return; }
    if (tool === "note") {
      beginNoteAt(event.currentTarget, snapMapPoint(point));
      return;
    }
    if (tool === "fog-add" && map.fog.mode === "shared") {
      const location = snapMapPoint(point); let insertAfter = 0; let closest = Infinity;
      map.fog.sharedPolygon.forEach((start, index) => { const end = map.fog.sharedPolygon[(index + 1) % map.fog.sharedPolygon.length]; const distance = distanceToSegment(location, start, end); if (distance < closest) { closest = distance; insertAfter = index; } });
      commit((current) => ({ ...current, fog: { ...current.fog, sharedPolygon: [...current.fog.sharedPolygon.slice(0, insertAfter + 1), location, ...current.fog.sharedPolygon.slice(insertAfter + 1)] } }));
      setSelectedFogVertex(insertAfter + 1); setTool("select"); setKeyboardStatus(`Fog corner created at ${spatialCoordinateAnnouncement(location)}.`); return;
    }
    if ((tool === "vision-wall" || tool === "vision-door" || tool === "vision-circle") && map.fog.mode === "dynamic") {
      setKeyboardAnchor({ tool, point: freeFogPoint(point) });
      if (tool === "vision-circle") setFogCirclePreview({ center: point, radius: 0.25 }); else setWallPreview({ start: point, end: point });
      setKeyboardStatus(`${tool === "vision-circle" ? "Round blocker center" : tool === "vision-door" ? "Vision door start" : "Vision wall start"} set. Move the cursor and press Enter to finish; Escape cancels.`);
    }
  };

  const updateSelectedAnnotationCoordinate = (axis: "x" | "y", value: number) => {
    if (!selectedAnnotation || !Number.isFinite(value)) return;
    const collection = selectedAnnotation.kind === "label" ? "labels" : "notes";
    commit((current) => ({ ...current, [collection]: current[collection].map((item) => item.id === selectedAnnotation.id ? { ...item, [axis]: Math.max(0, Math.min(axis === "x" ? current.width : current.height, value)) } : item) }));
  };
  const updateSelectedFogVertexCoordinate = (axis: "x" | "y", value: number) => {
    if (selectedFogVertex === null || !Number.isFinite(value)) return;
    commit((current) => ({ ...current, fog: { ...current.fog, sharedPolygon: current.fog.sharedPolygon.map((item, index) => index === selectedFogVertex ? { ...item, [axis]: Math.max(0, Math.min(axis === "x" ? current.width : current.height, value)) } : item) } }));
  };
  const updateSelectedBlockerCoordinate = (field: "x1" | "y1" | "x2" | "y2" | "x" | "y" | "radius", value: number) => {
    if (!selectedFogBlocker || !Number.isFinite(value)) return;
    if (selectedFogBlocker.kind === "circle") {
      commit((current) => ({ ...current, fog: { ...current.fog, circles: current.fog.circles.map((circle) => circle.id === selectedFogBlocker.id ? { ...circle, [field]: field === "radius" ? Math.max(0.25, Math.min(Math.min(current.width, current.height) / 2, value)) : Math.max(0, Math.min(field === "x" ? current.width : current.height, value)) } : circle) } }));
      return;
    }
    const collection = selectedFogBlocker.kind === "door" ? "doors" : "walls";
    commit((current) => ({ ...current, fog: { ...current.fog, [collection]: current.fog[collection].map((line) => line.id === selectedFogBlocker.id ? { ...line, [field]: Math.max(0, Math.min(field.startsWith("x") ? current.width : current.height, value)) } : line) } }));
  };

  const saveDraft = async () => {
    const result = await runCommand("save-map-draft", { mapPackage: map }, "Draft saved. Players still see the applied map.");
    if (result) { savedDraftRef.current = JSON.stringify(map); setDirty(false); }
  };
  const apply = async () => {
    const result = await runCommand("apply-map-draft", { mapPackage: map }, `Applied “${map.name}”. Players now receive this map.`);
    if (result) { savedDraftRef.current = JSON.stringify(map); setDirty(false); }
    return Boolean(result);
  };
  const discard = async () => {
    const result = await runCommand("discard-map-draft", {}, "Discarded the draft and restored the applied map.");
    if (!result) return false;
    const next = activeMapPackage ?? createMapPackageForImage(mapImages[0]);
    replaceDraft(next, false);
    return true;
  };
  const draftMatchesApplied = Boolean(activeMapPackage) && JSON.stringify(map) === JSON.stringify(activeMapPackage);
  const hasDraftChanges = dirty || !draftMatchesApplied;
  const requestDiscard = () => { if (hasDraftChanges) setExitPrompt("discard"); };
  const requestReturn = () => { if (dirty) { setMessage(""); setExitPrompt("return"); } else onClose(); };
  const discardAndReturn = async () => { if (await discard()) { setExitPrompt(null); onClose(); } };
  const applyAndReturn = async () => { if (await apply()) { setExitPrompt(null); onClose(); } };
  return <main className="workshop-shell">
    <header className="workshop-header">
      <div className="workshop-header-tools">
        <div className="workshop-visibility-toolbar" aria-label="Visibility setup">
          <label className="workshop-visibility-mode"><span className="visually-hidden">Visibility</span><select aria-label="Visibility mode" value={map.fog.mode} onChange={(event) => setFogMode(event.target.value as MapPackage["fog"]["mode"])}><option value="off">No fog</option><option value="shared">DM controlled</option><option value="dynamic">Player vision</option></select></label>
          <div className="workshop-visibility-tools" role="toolbar" aria-label="Map editing tools">
            <button className={tool === "select" ? "workshop-icon-tool is-active" : "workshop-icon-tool"} aria-label="Select map elements" aria-pressed={tool === "select"} data-tooltip={map.fog.mode === "dynamic" ? "Select: drag a blocker to move it, or drag either endpoint to reshape it" : map.fog.mode === "shared" ? "Select and drag shared-fog corners" : "Select and move map elements"} onClick={() => setTool("select")}><WorkshopToolIcon tool="select" /></button>
            {map.fog.mode === "shared" ? <button className={tool === "fog-add" ? "workshop-icon-tool is-active" : "workshop-icon-tool"} aria-label="Add fog corner" aria-pressed={tool === "fog-add"} data-tooltip="Add a shared-fog corner" onClick={() => setTool("fog-add")}><WorkshopToolIcon tool="fog-add" /></button> : null}
            {map.fog.mode === "shared" ? <button className="workshop-icon-tool" aria-label="Remove selected fog corner" data-tooltip="Remove selected fog corner" disabled={selectedFogVertex === null || map.fog.sharedPolygon.length <= 3} onClick={deleteSelectedFogItem}><WorkshopToolIcon tool="fog-remove" /></button> : null}
            {map.fog.mode === "dynamic" ? <>
              <button className={tool === "vision-wall" ? "workshop-icon-tool is-active" : "workshop-icon-tool"} aria-label="Vision wall" aria-pressed={tool === "vision-wall"} data-tooltip="Draw a vision wall. Windows need no vision blocker—leave a gap." onClick={() => setTool("vision-wall")}><WorkshopToolIcon tool="vision-wall" /></button>
              <button className={tool === "vision-door" ? "workshop-icon-tool is-active" : "workshop-icon-tool"} aria-label="Vision door" aria-pressed={tool === "vision-door"} data-tooltip="Draw a vision door" onClick={() => setTool("vision-door")}><WorkshopToolIcon tool="vision-door" /></button>
              <button className={tool === "vision-circle" ? "workshop-icon-tool is-active" : "workshop-icon-tool"} aria-label="Round blocker" aria-pressed={tool === "vision-circle"} data-tooltip="Draw a round blocker" onClick={() => setTool("vision-circle")}><WorkshopToolIcon tool="vision-circle" /></button>
            </> : null}
          </div>
          {map.fog.mode === "shared" ? <div className="workshop-visibility-actions"><button onClick={resetSharedFog}>Reset fog</button></div> : null}
          {map.fog.mode === "dynamic" && selectedFogBlocker ? <div className="workshop-visibility-actions is-selection"><span>Selected {selectedFogBlocker.kind}</span>{selectedFogDoor ? <button onClick={toggleSelectedVisionDoor}>{selectedFogDoor.open ? "Close door" : "Open door"}</button> : null}<button className="is-danger" onClick={deleteSelectedFogItem}>Delete</button></div> : null}
        </div>
        <div className="workshop-annotation-tools" role="toolbar" aria-label="Map labels and notes">
          <button className={tool === "label" ? "workshop-icon-tool is-active" : "workshop-icon-tool"} aria-label="Add map label" aria-pressed={tool === "label"} data-tooltip="Add a label: click the map, then type" onClick={() => { setPendingLabel(null); setPendingNote(null); setLabelText(""); setNoteText(""); setTool("label"); }}><WorkshopToolIcon tool="label" /><span>Label</span></button>
          <button className={tool === "note" ? "workshop-icon-tool is-active" : "workshop-icon-tool"} aria-label="Add DM note" aria-pressed={tool === "note"} data-tooltip="Add a private DM note" onClick={() => { setPendingLabel(null); setLabelText(""); setTool("note"); }}><WorkshopToolIcon tool="note" /><span>DM note</span></button>
        </div>
        <div className="workshop-history-tools" role="group" aria-label="Draft history"><button className="workshop-icon-tool" aria-label="Undo draft change" data-tooltip="Undo — Ctrl/Cmd + Z" disabled={!historyCounts.undo} onClick={undo}><WorkshopHistoryIcon direction="undo" /></button><button className="workshop-icon-tool" aria-label="Redo draft change" data-tooltip="Redo — Ctrl + Y or Cmd + Shift + Z" disabled={!historyCounts.redo} onClick={redo}><WorkshopHistoryIcon direction="redo" /></button></div>
      </div>
      <div className="workshop-header-title"><NightfallMark /><div><strong>{map.name}</strong><span>Encounter Setup · Draft</span></div></div>
      <div className="workshop-header-actions"><span className={dirty ? "draft-status is-dirty" : "draft-status"}>{dirty ? "Unsaved draft" : draftMatchesApplied ? "Applied" : "Draft saved"}</span><div className="workshop-action-tools" role="group" aria-label="Encounter setup actions"><button className="workshop-icon-tool" aria-label="Discard draft" data-tooltip="Discard the draft and restore the applied map" disabled={!hasDraftChanges || busy} onClick={requestDiscard}><WorkshopActionIcon action="discard" /><span>Discard</span></button><button className="workshop-icon-tool is-primary" aria-label="Apply draft" data-tooltip="Apply this draft to the encounter" disabled={busy || draftMatchesApplied} onClick={() => void apply()}><WorkshopActionIcon action="apply" /><span>Apply draft</span></button><button className="workshop-icon-tool" aria-label="Return to encounters" data-tooltip="Return to encounters" disabled={busy} onClick={requestReturn}><WorkshopActionIcon action="return" /><span>Return</span></button></div></div>
    </header>
    <div className="workshop-layout">
      <aside className="workshop-controls" aria-label="Encounter Setup controls">
        <section className="map-library-panel"><div className="workshop-section-heading"><small>Encounter map</small><strong>Draft</strong></div><p className="workshop-help">Save your preparation without changing the battle map. Apply the draft when it is ready for the encounter.</p><div className="button-row"><button className="primary-button" disabled={busy || !dirty} onClick={() => void saveDraft()}>{busy ? "Saving…" : "Save draft"}</button></div></section>
        {sidebarDetails}
        <section className="base-map-panel"><div className="workshop-section-heading"><strong>Base map</strong></div><div className="current-base-map"><NextImage src={mapThumbnailUrl(baseMap.assetPath)} alt="" width={96} height={64} unoptimized /><span><strong>{baseMap.name}</strong><small>{baseMap.biome} · {baseMap.gridWidth} × {baseMap.gridHeight}</small></span></div><button className="secondary-button" onClick={() => setBaseMapChooserOpen((open) => !open)}>{baseMapChooserOpen ? "Cancel change" : "Change base map"}</button>{baseMapChooserOpen ? <div className="full-scene-list" aria-label="Choose a different base map">{availableMapImages.map((image) => <button key={image.id} className={map.id === image.id ? "is-active" : ""} onClick={() => chooseScene(image)}><NextImage src={mapThumbnailUrl(image.assetPath)} alt="" width={96} height={64} loading="lazy" unoptimized /><span><strong>{image.name}</strong><small>{image.biome} · {image.gridWidth} × {image.gridHeight}</small></span></button>)}</div> : null}</section>
        <details className="map-object-list"><summary>Map details <span>{map.walls.length + map.portals.length + map.labels.length + map.notes.length}</span></summary>
          {map.walls.map((wall, index) => <div key={wall.id}><span>Wall {index + 1}</span><IconActionButton variant="delete" label={`Delete wall ${index + 1}`} onClick={() => deleteObject("walls", wall.id)} /></div>)}
          {map.portals.map((portal, index) => <div key={portal.id}><span>{portal.kind} {index + 1}<small>{portal.orientation}</small></span><IconActionButton variant="delete" label={`Delete ${portal.kind} ${index + 1}`} onClick={() => deleteObject("portals", portal.id)} /></div>)}
          {map.labels.map((label, index) => <div key={label.id}><button className="map-object-select" aria-pressed={selectedAnnotation?.kind === "label" && selectedAnnotation.id === label.id} onClick={() => { const canvas = canvasRef.current; setSelectedFogVertex(null); setSelectedFogBlocker(null); if (canvas) beginLabelAt(canvas, { x: label.x, y: label.y }, label); else setSelectedAnnotation({ kind: "label", id: label.id }); }}><span>{label.text}<small>{label.visibility} · x {label.x}, y {label.y}</small></span></button><IconActionButton variant="delete" label={`Delete label ${index + 1}`} onClick={() => deleteObject("labels", label.id)} /></div>)}
          {map.notes.map((note, index) => <div key={note.id}><button className="map-object-select" aria-pressed={selectedAnnotation?.kind === "note" && selectedAnnotation.id === note.id} onClick={() => { const canvas = canvasRef.current; setSelectedFogVertex(null); setSelectedFogBlocker(null); if (canvas) beginNoteAt(canvas, { x: note.x, y: note.y }, note); else setSelectedAnnotation({ kind: "note", id: note.id }); }}><span>DM note {index + 1}<small>{note.text} · x {note.x}, y {note.y}</small></span></button><IconActionButton variant="delete" label={`Delete note ${index + 1}`} onClick={() => deleteObject("notes", note.id)} /></div>)}
        </details>
        <details className="map-object-list vision-object-list"><summary>Vision geometry <span>{map.fog.mode === "shared" ? map.fog.sharedPolygon.length : map.fog.walls.length + map.fog.doors.length + map.fog.circles.length}</span></summary>
          {map.fog.mode === "shared" ? map.fog.sharedPolygon.map((point, index) => <div key={`fog-corner-${index}`}><button className="map-object-select" aria-pressed={selectedFogVertex === index} onClick={() => { setSelectedFogVertex(index); setSelectedAnnotation(null); setSelectedFogBlocker(null); }}><span>Fog corner {index + 1}<small>x {point.x}, y {point.y}</small></span></button></div>) : null}
          {map.fog.mode === "dynamic" ? <>{map.fog.walls.map((wall, index) => <div key={wall.id}><button className="map-object-select" aria-pressed={selectedFogBlocker?.kind === "wall" && selectedFogBlocker.id === wall.id} onClick={() => { setSelectedFogBlocker({ kind: "wall", id: wall.id }); setSelectedAnnotation(null); setSelectedFogVertex(null); }}><span>Vision wall {index + 1}<small>{wall.x1}, {wall.y1} to {wall.x2}, {wall.y2}</small></span></button></div>)}{map.fog.doors.map((door, index) => <div key={door.id}><button className="map-object-select" aria-pressed={selectedFogBlocker?.kind === "door" && selectedFogBlocker.id === door.id} onClick={() => { setSelectedFogBlocker({ kind: "door", id: door.id }); setSelectedAnnotation(null); setSelectedFogVertex(null); }}><span>Vision door {index + 1}<small>{door.open ? "open" : "closed"} · {door.x1}, {door.y1} to {door.x2}, {door.y2}</small></span></button></div>)}{map.fog.circles.map((circle, index) => <div key={circle.id}><button className="map-object-select" aria-pressed={selectedFogBlocker?.kind === "circle" && selectedFogBlocker.id === circle.id} onClick={() => { setSelectedFogBlocker({ kind: "circle", id: circle.id }); setSelectedAnnotation(null); setSelectedFogVertex(null); }}><span>Round blocker {index + 1}<small>x {circle.x}, y {circle.y}, radius {circle.radius}</small></span></button></div>)}</> : null}
        </details>
        {selectedLabel || selectedNote ? <section className="selected-scene-panel"><div className="workshop-section-heading"><small>{selectedLabel ? "Selected label" : "Selected DM note"}</small><strong>{selectedLabel?.text ?? `Note ${map.notes.findIndex((note) => note.id === selectedNote?.id) + 1}`}</strong></div>{selectedNote ? <p className="workshop-help selected-note-copy">{selectedNote.text}</p> : <p className="workshop-help">{selectedLabel?.visibility === "dm" ? "Visible only to the DM." : "Visible to everyone after the scene is applied."}</p>}<div className="geometry-fields"><label>X coordinate<input aria-label="Selected annotation X coordinate" type="number" min={0} max={map.width} step={0.25} value={selectedLabel?.x ?? selectedNote?.x ?? 0} onChange={(event) => updateSelectedAnnotationCoordinate("x", event.currentTarget.valueAsNumber)} /></label><label>Y coordinate<input aria-label="Selected annotation Y coordinate" type="number" min={0} max={map.height} step={0.25} value={selectedLabel?.y ?? selectedNote?.y ?? 0} onChange={(event) => updateSelectedAnnotationCoordinate("y", event.currentTarget.valueAsNumber)} /></label></div><button className="danger-button" onClick={deleteSelectedAnnotation}>Delete</button></section> : null}
        {selectedFogVertex !== null && map.fog.sharedPolygon[selectedFogVertex] ? <section className="selected-scene-panel"><div className="workshop-section-heading"><small>Selected fog corner</small><strong>Corner {selectedFogVertex + 1}</strong></div><div className="geometry-fields"><label>X coordinate<input aria-label="Selected fog corner X coordinate" type="number" min={0} max={map.width} step={0.25} value={map.fog.sharedPolygon[selectedFogVertex].x} onChange={(event) => updateSelectedFogVertexCoordinate("x", event.currentTarget.valueAsNumber)} /></label><label>Y coordinate<input aria-label="Selected fog corner Y coordinate" type="number" min={0} max={map.height} step={0.25} value={map.fog.sharedPolygon[selectedFogVertex].y} onChange={(event) => updateSelectedFogVertexCoordinate("y", event.currentTarget.valueAsNumber)} /></label></div><button className="danger-button" disabled={map.fog.sharedPolygon.length <= 3} onClick={deleteSelectedFogItem}>Delete corner</button></section> : null}
        {selectedFogWall || selectedFogDoor ? <section className="selected-scene-panel"><div className="workshop-section-heading"><small>Selected vision {selectedFogDoor ? "door" : "wall"}</small><strong>Endpoint geometry</strong></div><div className="geometry-fields is-four"><label>Start X<input aria-label="Selected blocker start X coordinate" type="number" min={0} max={map.width} step={0.25} value={selectedFogWall?.x1 ?? selectedFogDoor?.x1 ?? 0} onChange={(event) => updateSelectedBlockerCoordinate("x1", event.currentTarget.valueAsNumber)} /></label><label>Start Y<input aria-label="Selected blocker start Y coordinate" type="number" min={0} max={map.height} step={0.25} value={selectedFogWall?.y1 ?? selectedFogDoor?.y1 ?? 0} onChange={(event) => updateSelectedBlockerCoordinate("y1", event.currentTarget.valueAsNumber)} /></label><label>End X<input aria-label="Selected blocker end X coordinate" type="number" min={0} max={map.width} step={0.25} value={selectedFogWall?.x2 ?? selectedFogDoor?.x2 ?? 0} onChange={(event) => updateSelectedBlockerCoordinate("x2", event.currentTarget.valueAsNumber)} /></label><label>End Y<input aria-label="Selected blocker end Y coordinate" type="number" min={0} max={map.height} step={0.25} value={selectedFogWall?.y2 ?? selectedFogDoor?.y2 ?? 0} onChange={(event) => updateSelectedBlockerCoordinate("y2", event.currentTarget.valueAsNumber)} /></label></div>{selectedFogDoor ? <button className="secondary-button" onClick={toggleSelectedVisionDoor}>{selectedFogDoor.open ? "Close door" : "Open door"}</button> : null}<button className="danger-button" onClick={deleteSelectedFogItem}>Delete</button></section> : null}
        {selectedFogCircle ? <section className="selected-scene-panel"><div className="workshop-section-heading"><small>Selected round blocker</small><strong>Center and radius</strong></div><div className="geometry-fields is-three"><label>Center X<input aria-label="Selected round blocker X coordinate" type="number" min={0} max={map.width} step={0.25} value={selectedFogCircle.x} onChange={(event) => updateSelectedBlockerCoordinate("x", event.currentTarget.valueAsNumber)} /></label><label>Center Y<input aria-label="Selected round blocker Y coordinate" type="number" min={0} max={map.height} step={0.25} value={selectedFogCircle.y} onChange={(event) => updateSelectedBlockerCoordinate("y", event.currentTarget.valueAsNumber)} /></label><label>Radius<input aria-label="Selected round blocker radius" type="number" min={0.25} max={Math.min(map.width, map.height) / 2} step={0.25} value={selectedFogCircle.radius} onChange={(event) => updateSelectedBlockerCoordinate("radius", event.currentTarget.valueAsNumber)} /></label></div><button className="danger-button" onClick={deleteSelectedFogItem}>Delete</button></section> : null}
      </aside>
      <section className="workshop-canvas-panel" aria-label="Editable map"><div className="workshop-canvas-heading"><div><small>Encounter map draft</small><strong>{map.name} · {map.width} × {map.height}</strong></div><span>{map.visual.pixelWidth} × {map.visual.pixelHeight} base · {dirty ? "Unsaved changes" : draftMatchesApplied ? "Applied" : "Saved privately"}</span></div><div className="workshop-canvas-frame" style={{ aspectRatio: `${map.width} / ${map.height}` }}><p id="workshop-keyboard-help" className="visually-hidden">Arrow keys move the map cursor one cell; Shift plus arrows moves five cells. Enter activates the selected workshop tool. Space grabs or drops a selected object. Delete removes a selected object. Escape cancels a staged shape or move. Exact geometry is also editable in the controls sidebar.</p><canvas ref={canvasRef} onFocus={onCanvasFocus} onKeyDown={onCanvasKeyDown} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={finishPointer} onPointerCancel={finishPointer} aria-describedby="workshop-keyboard-help" aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Enter Space Delete Escape" aria-label={`${map.name} editable map draft`} role="application" tabIndex={0} />{pendingLabel ? <form className={`workshop-inline-label-editor${pendingLabel.controlsBelow ? " has-controls-below" : ""}${labelVisibility === "dm" ? " is-private" : ""}`} aria-label={pendingLabel.labelId ? "Edit map label" : "New map label"} style={{ left: `${pendingLabel.leftPercent}%`, top: `${pendingLabel.topPercent}%`, "--label-font-size": `${pendingLabel.fontSize}px` } as CSSProperties} onSubmit={(event) => { event.preventDefault(); finishPendingLabel(); }} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); cancelPendingLabel(); canvasRef.current?.focus(); } else if (event.key === "Enter" && event.target === labelEditorRef.current) { event.preventDefault(); finishPendingLabel(); } }} onBlur={(event) => { if (event.currentTarget.contains(event.relatedTarget as Node | null)) return; if (labelText.trim()) finishPendingLabel(); else cancelPendingLabel(); }}><label className="workshop-inline-label-field"><span aria-hidden="true">{labelText || "Label"}</span><input ref={labelEditorRef} aria-label="Label text" maxLength={120} value={labelText} placeholder="Label" onChange={(event) => setLabelText(event.target.value)} /></label><div className="workshop-inline-label-visibility" role="group" aria-label="Label visibility"><button type="button" aria-pressed={labelVisibility === "everyone"} onPointerDown={(event) => event.preventDefault()} onClick={() => { setLabelVisibility("everyone"); labelEditorRef.current?.focus(); }}>Everyone</button><button type="button" aria-pressed={labelVisibility === "dm"} onPointerDown={(event) => event.preventDefault()} onClick={() => { setLabelVisibility("dm"); labelEditorRef.current?.focus(); }}>DM only</button></div></form> : null}{pendingNote ? <form className={`workshop-inline-note-editor align-${pendingNote.horizontalAlign}${pendingNote.controlsBelow ? " has-controls-below" : ""}`} aria-label={pendingNote.noteId ? "Edit DM note" : "New DM note"} style={{ left: `${pendingNote.leftPercent}%`, top: `${pendingNote.topPercent}%`, "--note-marker-size": `${pendingNote.markerSize}px` } as CSSProperties} onSubmit={(event) => { event.preventDefault(); finishPendingNote(); }} onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); cancelPendingNote(); canvasRef.current?.focus(); } else if (event.key === "Enter" && !event.shiftKey && event.target === noteEditorRef.current) { event.preventDefault(); finishPendingNote(); } }} onBlur={(event) => { if (event.currentTarget.contains(event.relatedTarget as Node | null)) return; if (noteText.trim()) finishPendingNote(); else cancelPendingNote(); }}><span className="workshop-inline-note-anchor" aria-hidden="true">{pendingNote.noteId ? map.notes.findIndex((note) => note.id === pendingNote.noteId) + 1 : map.notes.length + 1}</span><div className="workshop-inline-note-panel"><span>DM only</span><textarea ref={noteEditorRef} aria-label="DM note text" maxLength={500} rows={3} value={noteText} placeholder="Private note" onChange={(event) => setNoteText(event.target.value)} /><small>Enter saves · Shift + Enter adds a line</small></div></form> : null}</div><div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{keyboardStatus}</div><div className="workshop-legend"><span><i className="legend-grid" />Labels and notes align to the grid</span><span>Focus the map for keyboard editing; exact geometry is available in the sidebar</span></div>{message ? <div className="workshop-message" role="status">{message}</div> : null}</section>
    </div>
    {exitPrompt === "discard" ? <ModalDialog labelledBy="discard-workshop-title" describedBy="discard-workshop-description" closeOnBackdrop onDismiss={() => setExitPrompt(null)}><div className="eyebrow">Encounter map draft</div><h2 id="discard-workshop-title">Discard the draft?</h2><p id="discard-workshop-description">This restores the map currently applied to the encounter and permanently removes the draft’s vision geometry, fog corners, labels, and notes.</p><div className="button-row"><button className="secondary-button" data-dialog-initial-focus onClick={() => setExitPrompt(null)}>Keep editing</button><button className="danger-button" disabled={busy} onClick={() => void discard().then((discarded) => { if (discarded) setExitPrompt(null); })}>Discard draft</button></div></ModalDialog> : null}
    {exitPrompt === "return" ? <ModalDialog labelledBy="return-workshop-title" describedBy="return-workshop-description" closeOnBackdrop onDismiss={() => setExitPrompt(null)}><div className="eyebrow">Encounter map draft</div><h2 id="return-workshop-title">Return to encounters with unsaved changes?</h2><p id="return-workshop-description">These latest draft changes have not been saved. Keep editing, discard the draft and return to the encounter list, or apply it before returning.</p>{message ? <div className="workshop-message is-error" role="alert">{message}</div> : null}<div className="button-row workshop-return-options"><button className="secondary-button" data-dialog-initial-focus onClick={() => setExitPrompt(null)}>Keep editing</button><button className="danger-button" onClick={() => void discardAndReturn()}>Discard and return</button><button className="primary-button" disabled={busy} onClick={() => void applyAndReturn()}>{busy ? "Applying…" : "Apply and return"}</button></div></ModalDialog> : null}
  </main>;
}
