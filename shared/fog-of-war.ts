import { distanceToSegment } from "./battle-map-geometry.ts";
import type { FogCircle, FogConfig, FogDoor, FogSegment, MapPackage } from "./map-package";
import type { FogVisibility, MapPoint, Role } from "./contracts";

const ANGLE_EPSILON = 0.00001;
// A 16-sided approximation is visually smooth at battle-map scale while keeping
// ray casting comfortably below a frame budget on maps with many blockers.
const CIRCLE_SIDES = 16;

type Segment = Omit<FogSegment, "id"> | FogSegment | FogDoor;
type FogBlocker = { kind: "wall" | "door" | "circle"; id: string };
export type FogBlockerTarget = FogBlocker & { handle: "start" | "end" | "body" | "radius" };

export function defaultSharedFogPolygon(width: number, height: number): MapPoint[] {
  return [
    { x: 0, y: 0 }, { x: width / 2, y: 0 }, { x: width, y: 0 },
    { x: width, y: height / 2 }, { x: width, y: height }, { x: width / 2, y: height },
    { x: 0, y: height }, { x: 0, y: height / 2 },
  ];
}

export function ensureSharedFogPolygon(polygon: MapPoint[], width: number, height: number): MapPoint[] {
  const oldDefault = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  const isOldDefault = polygon?.length === oldDefault.length && polygon.every((point, index) => point.x === oldDefault[index].x && point.y === oldDefault[index].y);
  return isOldDefault ? defaultSharedFogPolygon(width, height) : polygon;
}

export function insertSharedFogPoint(polygon: MapPoint[]): MapPoint[] {
  if (!Array.isArray(polygon) || polygon.length < 2) return polygon;
  let edgeIndex = 0; let longest = -1;
  polygon.forEach((start, index) => {
    const end = polygon[(index + 1) % polygon.length]; const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (length > longest) { longest = length; edgeIndex = index; }
  });
  const start = polygon[edgeIndex]; const end = polygon[(edgeIndex + 1) % polygon.length];
  return [...polygon.slice(0, edgeIndex + 1), { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, ...polygon.slice(edgeIndex + 1)];
}

export function defaultFogConfig(width: number, height: number): FogConfig {
  return {
    mode: "off",
    sharedPolygon: defaultSharedFogPolygon(width, height),
    walls: [], doors: [], circles: [],
  };
}

export function pointInPolygon(point: MapPoint, polygon: MapPoint[]): boolean {
  if (!Array.isArray(polygon) || polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]; const b = polygon[j];
    if (((a.y > point.y) !== (b.y > point.y)) && point.x < (b.x - a.x) * (point.y - a.y) / ((b.y - a.y) || Number.EPSILON) + a.x) inside = !inside;
  }
  return inside;
}


function blockerTargets(fog: FogConfig, preferred: FogBlocker | null): FogBlocker[] {
  const targets: FogBlocker[] = [];
  if (preferred) targets.push(preferred);
  for (const kind of ["circle", "door", "wall"] as const) {
    const collection: Array<FogCircle | FogDoor | FogSegment> = kind === "circle" ? fog.circles : kind === "door" ? fog.doors : fog.walls;
    for (const item of [...collection].reverse()) if (!preferred || preferred.kind !== kind || preferred.id !== item.id) targets.push({ kind, id: item.id });
  }
  return targets;
}

export function fogBlockerHandleAtPoint(fog: FogConfig, point: MapPoint, tolerance = 0.3, preferred: FogBlocker | null = null): FogBlockerTarget | null {
  for (const target of blockerTargets(fog, preferred)) {
    if (target.kind === "circle") {
      const item = fog.circles.find((candidate) => candidate.id === target.id); if (!item) continue;
      const distance = Math.hypot(point.x - item.x, point.y - item.y);
      if (Math.abs(distance - item.radius) <= tolerance) return { ...target, handle: "radius" };
      if (distance <= item.radius) return { ...target, handle: "body" };
      continue;
    }
    const item = (target.kind === "door" ? fog.doors : fog.walls).find((candidate) => candidate.id === target.id); if (!item) continue;
    if (Math.hypot(point.x - item.x1, point.y - item.y1) <= tolerance) return { ...target, handle: "start" };
    if (Math.hypot(point.x - item.x2, point.y - item.y2) <= tolerance) return { ...target, handle: "end" };
    if (distanceToSegment(point, { x: item.x1, y: item.y1 }, { x: item.x2, y: item.y2 }) <= tolerance) return { ...target, handle: "body" };
  }
  return null;
}

const rounded = (value: number): number => Math.round(value * 1000) / 1000;
const bounded = (value: number, minimum: number, maximum: number): number => Math.min(maximum, Math.max(minimum, value));

export function dragFogBlocker(fog: FogConfig, target: FogBlockerTarget, start: MapPoint, current: MapPoint, width: number, height: number): FogConfig {
  if (target.kind === "circle") {
    const item = fog.circles.find((candidate) => candidate.id === target.id); if (!item) return fog;
    let updated: FogCircle;
    if (target.handle === "radius") updated = { ...item, radius: rounded(bounded(Math.hypot(current.x - item.x, current.y - item.y), 0.1, Math.max(width, height))) };
    else updated = { ...item, x: rounded(bounded(item.x + current.x - start.x, 0, width)), y: rounded(bounded(item.y + current.y - start.y, 0, height)) };
    return { ...fog, circles: fog.circles.map((candidate) => candidate.id === target.id ? updated : candidate) };
  }
  const collection = target.kind === "door" ? fog.doors : fog.walls;
  const item = collection.find((candidate) => candidate.id === target.id); if (!item) return fog;
  let updated: FogSegment | FogDoor;
  if (target.handle === "start") updated = { ...item, x1: rounded(bounded(current.x, 0, width)), y1: rounded(bounded(current.y, 0, height)) };
  else if (target.handle === "end") updated = { ...item, x2: rounded(bounded(current.x, 0, width)), y2: rounded(bounded(current.y, 0, height)) };
  else {
    const requestedX = current.x - start.x; const requestedY = current.y - start.y;
    const deltaX = bounded(requestedX, -Math.min(item.x1, item.x2), width - Math.max(item.x1, item.x2));
    const deltaY = bounded(requestedY, -Math.min(item.y1, item.y2), height - Math.max(item.y1, item.y2));
    updated = { ...item, x1: rounded(item.x1 + deltaX), y1: rounded(item.y1 + deltaY), x2: rounded(item.x2 + deltaX), y2: rounded(item.y2 + deltaY) };
  }
  return target.kind === "door"
    ? { ...fog, doors: fog.doors.map((candidate) => candidate.id === target.id ? updated as FogDoor : candidate) }
    : { ...fog, walls: fog.walls.map((candidate) => candidate.id === target.id ? updated : candidate) };
}

function blockerSegments(fog: FogConfig, width: number, height: number): Segment[] {
  const segments: Segment[] = [
    { x1: 0, y1: 0, x2: width, y2: 0 }, { x1: width, y1: 0, x2: width, y2: height },
    { x1: width, y1: height, x2: 0, y2: height }, { x1: 0, y1: height, x2: 0, y2: 0 },
    ...fog.walls, ...fog.doors.filter((door) => !door.open),
  ];
  for (const circle of fog.circles) {
    for (let index = 0; index < CIRCLE_SIDES; index += 1) {
      const start = index / CIRCLE_SIDES * Math.PI * 2; const end = (index + 1) / CIRCLE_SIDES * Math.PI * 2;
      segments.push({ x1: circle.x + Math.cos(start) * circle.radius, y1: circle.y + Math.sin(start) * circle.radius, x2: circle.x + Math.cos(end) * circle.radius, y2: circle.y + Math.sin(end) * circle.radius });
    }
  }
  return segments;
}

export function visibilityPolygon(origin: MapPoint, fog: FogConfig, width: number, height: number): MapPoint[] {
  const segments = blockerSegments(fog, width, height);
  const segCount = segments.length;
  // Precompute segment origin/delta arrays to avoid repeated property reads and
  // object allocations inside the O(rays * segments) intersection loop.
  const segX1 = new Float64Array(segCount);
  const segY1 = new Float64Array(segCount);
  const segDx = new Float64Array(segCount);
  const segDy = new Float64Array(segCount);
  const points = new Map<string, MapPoint>();
  for (let i = 0; i < segCount; i += 1) {
    const segment = segments[i];
    segX1[i] = segment.x1;
    segY1[i] = segment.y1;
    segDx[i] = segment.x2 - segment.x1;
    segDy[i] = segment.y2 - segment.y1;
    const key1 = `${segment.x1.toFixed(6)}:${segment.y1.toFixed(6)}`;
    if (!points.has(key1)) points.set(key1, { x: segment.x1, y: segment.y1 });
    const key2 = `${segment.x2.toFixed(6)}:${segment.y2.toFixed(6)}`;
    if (!points.has(key2)) points.set(key2, { x: segment.x2, y: segment.y2 });
  }
  const ox = origin.x;
  const oy = origin.y;
  const hits: Array<{ x: number; y: number; angle: number }> = [];
  for (const point of points.values()) {
    const baseAngle = Math.atan2(point.y - oy, point.x - ox);
    for (let offset = -1; offset <= 1; offset += 1) {
      const angle = baseAngle + offset * ANGLE_EPSILON;
      const rayX = Math.cos(angle);
      const rayY = Math.sin(angle);
      let bestDistance = Infinity;
      for (let i = 0; i < segCount; i += 1) {
        const sdx = segDx[i];
        const sdy = segDy[i];
        const denominator = rayX * sdy - rayY * sdx;
        if (denominator > -1e-10 && denominator < 1e-10) continue;
        const dx = segX1[i] - ox;
        const dy = segY1[i] - oy;
        const rayDistance = (dx * sdy - dy * sdx) / denominator;
        if (rayDistance < 0 || rayDistance >= bestDistance) continue;
        const segmentPosition = (dx * rayY - dy * rayX) / denominator;
        if (segmentPosition < 0 || segmentPosition > 1) continue;
        bestDistance = rayDistance;
      }
      if (bestDistance < Infinity) {
        hits.push({ x: ox + rayX * bestDistance, y: oy + rayY * bestDistance, angle });
      }
    }
  }
  hits.sort((a, b) => a.angle - b.angle);
  return hits.map(({ x, y }) => ({ x, y }));
}

export function revealedRoundBlockers(origins: MapPoint[], polygons: MapPoint[][], circles: FogCircle[]): FogCircle[] {
  return circles.filter((circle) => origins.some((origin, index) => {
    const distance = Math.hypot(origin.x - circle.x, origin.y - circle.y);
    if (distance <= circle.radius) return true;
    const revealMargin = Math.max(0.001, circle.radius * 0.001);
    const surface = {
      x: circle.x + (origin.x - circle.x) / distance * (circle.radius + revealMargin),
      y: circle.y + (origin.y - circle.y) / distance * (circle.radius + revealMargin),
    };
    return pointInPolygon(surface, polygons[index] ?? []);
  }));
}

export function visibilityForViewer(mapPackage: Pick<MapPackage, "width" | "height" | "fog"> | null, tokens: Array<MapPoint & { kind: string; controlledByViewer: boolean }>, viewer: { role: Role } | null): FogVisibility {
  const fog = mapPackage?.fog;
  if (!fog || fog.mode === "off" || viewer?.role === "dm") return { mode: fog?.mode ?? "off", polygons: [] };
  if (fog.mode === "shared") return { mode: "shared", polygons: [], hiddenPolygon: fog.sharedPolygon };
  const origins = tokens.filter((token) => token.controlledByViewer && token.kind !== "spell-effect").map((token) => ({ x: token.x, y: token.y }));
  const polygons = origins.map((origin) => visibilityPolygon(origin, fog, mapPackage.width, mapPackage.height));
  return {
    mode: "dynamic",
    polygons,
    revealedCircles: revealedRoundBlockers(origins, polygons, fog.circles),
    geometry: { walls: fog.walls, doors: fog.doors, circles: fog.circles },
  };
}

export function pointVisibleToViewer(point: MapPoint, visibility: FogVisibility | null): boolean {
  if (!visibility || visibility.mode === "off") return true;
  if (visibility.mode === "shared") return !pointInPolygon(point, visibility.hiddenPolygon ?? []);
  return visibility.polygons.some((polygon) => pointInPolygon(point, polygon))
    || (visibility.revealedCircles ?? []).some((circle) => Math.hypot(point.x - circle.x, point.y - circle.y) <= circle.radius);
}
