import { normalizeAltitude } from "./token-altitude.ts";
import {
  MAX_SPELL_CONE_ANGLE_DEGREES,
  MAX_SPELL_CONE_RANGE_FEET,
  SPELL_AREA_SIZES,
  type SpellAreaSize,
} from "./spell-effects.ts";

export const LIVE_PREVIEW_TTL_MS = 4_000;
export const LIVE_PREVIEW_BROADCAST_INTERVAL_MS = 85;
export const LIVE_POLL_MOTION_DELAY_MS = 100;
export const LIVE_PREVIEW_MIN_MOVE_DELTA = 0.035;

export type LivePreviewPayload = {
  tokenId: string;
  x: number;
  y: number;
  altitude: number;
  spellConeDirection?: number;
  spellConeRange?: number;
  spellConeAngle?: number;
  spellAreaSize?: SpellAreaSize;
};

export type RemoteTokenPreview = LivePreviewPayload & {
  participantId: string;
  participantName: string;
  updatedAt: number;
};

export type PreviewEventsPayload = {
  kind: "previews";
  version: number;
  previews: RemoteTokenPreview[];
  previewHash: string;
};

function roundCoord(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

export function validateLivePreviewInput(
  raw: Record<string, unknown>,
  gridWidth: number,
  gridHeight: number,
): LivePreviewPayload | null {
  const tokenId = typeof raw.tokenId === "string" ? raw.tokenId.trim() : "";
  if (!tokenId || tokenId.length > 96) return null;
  const x = Number(raw.x);
  const y = Number(raw.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > gridWidth || y > gridHeight) {
    return null;
  }
  const altitude = normalizeAltitude(raw.altitude ?? 0);
  const preview: LivePreviewPayload = {
    tokenId,
    x: roundCoord(x),
    y: roundCoord(y),
    altitude,
  };
  if (raw.spellConeDirection !== undefined && raw.spellConeDirection !== null) {
    const dir = Number(raw.spellConeDirection);
    if (!Number.isFinite(dir)) return null;
    preview.spellConeDirection = ((Math.round(dir) % 360) + 360) % 360;
  }
  if (raw.spellConeRange !== undefined && raw.spellConeRange !== null) {
    const range = Number(raw.spellConeRange);
    if (!Number.isFinite(range) || range < 5 || range > MAX_SPELL_CONE_RANGE_FEET) return null;
    preview.spellConeRange = Math.round(range);
  }
  if (raw.spellConeAngle !== undefined && raw.spellConeAngle !== null) {
    const angle = Number(raw.spellConeAngle);
    if (!Number.isFinite(angle) || angle < 1 || angle > MAX_SPELL_CONE_ANGLE_DEGREES) return null;
    preview.spellConeAngle = Math.round(angle);
  }
  if (raw.spellAreaSize !== undefined && raw.spellAreaSize !== null) {
    if (typeof raw.spellAreaSize !== "string" || !SPELL_AREA_SIZES.includes(raw.spellAreaSize as SpellAreaSize)) {
      return null;
    }
    preview.spellAreaSize = raw.spellAreaSize as SpellAreaSize;
  }
  return preview;
}

export function previewSetFingerprint(previews: readonly RemoteTokenPreview[]): string {
  if (previews.length === 0) return "";
  const sorted = [...previews].sort((a, b) => a.tokenId.localeCompare(b.tokenId));
  let hash = 2_166_136_261;
  for (const item of sorted) {
    const chunk = `${item.tokenId}|${item.participantId}|${item.x.toFixed(3)}|${item.y.toFixed(3)}|${item.altitude}|${item.spellConeDirection ?? ""}|${item.spellConeRange ?? ""}|${item.spellConeAngle ?? ""}|${item.spellAreaSize ?? ""};`;
    for (let i = 0; i < chunk.length; i += 1) {
      hash ^= chunk.charCodeAt(i);
      hash = Math.imul(hash, 16_777_619);
    }
  }
  return (hash >>> 0).toString(36);
}

export function previewChangedSignificantly(
  previous: LivePreviewPayload | null,
  next: LivePreviewPayload,
): boolean {
  if (!previous || previous.tokenId !== next.tokenId) return true;
  if (previous.altitude !== next.altitude) return true;
  if (previous.spellConeDirection !== next.spellConeDirection) return true;
  if (previous.spellConeRange !== next.spellConeRange) return true;
  if (previous.spellConeAngle !== next.spellConeAngle) return true;
  if (previous.spellAreaSize !== next.spellAreaSize) return true;
  return Math.hypot(next.x - previous.x, next.y - previous.y) >= LIVE_PREVIEW_MIN_MOVE_DELTA;
}

export function shouldBroadcastPreview(
  lastSent: { preview: LivePreviewPayload; sentAt: number } | null,
  next: LivePreviewPayload,
  now: number,
  minIntervalMs = LIVE_PREVIEW_BROADCAST_INTERVAL_MS,
): boolean {
  if (!lastSent) return true;
  if (lastSent.preview.tokenId !== next.tokenId) return true;
  if (now - lastSent.sentAt < minIntervalMs) return false;
  return previewChangedSignificantly(lastSent.preview, next);
}

export function interpolateAngleDegrees(from: number, to: number, alpha: number): number {
  const delta = ((((to - from) % 360) + 540) % 360) - 180;
  return (((from + delta * alpha) % 360) + 360) % 360;
}

export function interpolateRemotePreview(
  current: RemoteTokenPreview,
  target: RemoteTokenPreview,
  alpha: number,
): { value: RemoteTokenPreview; settled: boolean } {
  const clamped = Math.max(0, Math.min(1, alpha));
  const dx = target.x - current.x;
  const dy = target.y - current.y;
  const dist = Math.hypot(dx, dy);
  const coneDirDiff = target.spellConeDirection !== undefined && current.spellConeDirection !== undefined
    ? Math.abs(((((target.spellConeDirection - current.spellConeDirection) % 360) + 540) % 360) - 180)
    : 0;
  const coneRangeDiff = target.spellConeRange !== undefined && current.spellConeRange !== undefined
    ? Math.abs(target.spellConeRange - current.spellConeRange)
    : 0;
  const coneAngleDiff = target.spellConeAngle !== undefined && current.spellConeAngle !== undefined
    ? Math.abs(target.spellConeAngle - current.spellConeAngle)
    : 0;
  if (dist < 0.008 && coneDirDiff < 0.4 && coneRangeDiff < 0.25 && coneAngleDiff < 0.25) {
    return { value: target, settled: true };
  }
  return {
    value: {
      ...target,
      x: current.x + dx * clamped,
      y: current.y + dy * clamped,
      spellConeDirection: target.spellConeDirection !== undefined
        ? current.spellConeDirection !== undefined
          ? interpolateAngleDegrees(current.spellConeDirection, target.spellConeDirection, clamped)
          : target.spellConeDirection
        : undefined,
      spellConeRange: target.spellConeRange !== undefined
        ? current.spellConeRange !== undefined
          ? current.spellConeRange + (target.spellConeRange - current.spellConeRange) * clamped
          : target.spellConeRange
        : undefined,
      spellConeAngle: target.spellConeAngle !== undefined
        ? current.spellConeAngle !== undefined
          ? current.spellConeAngle + (target.spellConeAngle - current.spellConeAngle) * clamped
          : target.spellConeAngle
        : undefined,
    },
    settled: false,
  };
}

export function isPreviewEventsPayload(value: unknown): value is PreviewEventsPayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const candidate = value as Partial<PreviewEventsPayload>;
  return candidate.kind === "previews" &&
    Number.isFinite(candidate.version) &&
    Array.isArray(candidate.previews) &&
    typeof candidate.previewHash === "string";
}
