import { MAX_ANNOTATIONS_PER_ENCOUNTER } from "./resource-limits.ts";

export type HistoryRow = { id: string; action_type: string; payload_json: string };

const REVERSIBLE_ACTION_TYPES = new Set([
  "token_moved",
  "hp_changed",
  "initiative_set",
  "initiative_group_set",
  "effect_added",
  "effect_removed",
  "annotation_added",
  "annotation_removed",
  "annotations_cleared",
  "token_created",
  "spell_effect_dismissed",
  "token_deleted",
  "token_updated",
]);

export function isReversibleHistoryRow(row: HistoryRow): boolean {
  if (row.action_type === "action_undone" || row.action_type === "action_redone") return true;
  if (!REVERSIBLE_ACTION_TYPES.has(row.action_type)) return false;
  if (row.action_type === "token_deleted") {
    try { return JSON.parse(row.payload_json)?.token?.kind === "summon"; }
    catch { return false; }
  }
  if (row.action_type !== "annotation_added" && row.action_type !== "annotation_removed" &&
      row.action_type !== "annotations_cleared") return true;
  try {
    const payload = JSON.parse(row.payload_json);
    if (row.action_type === "annotations_cleared") {
      return Array.isArray(payload?.annotations) && payload.annotations.length > 0 &&
        payload.annotations.length <= MAX_ANNOTATIONS_PER_ENCOUNTER &&
        payload.annotations.every((annotation: { annotationType?: unknown }) =>
          annotation?.annotationType === "drawing"
        );
    }
    const annotation = payload?.annotation ?? payload;
    // Pings and both spotlight styles expire on their own. Only durable drawings belong in
    // undo history, including when reading action rows created by older builds.
    return annotation?.annotationType === "drawing";
  } catch {
    return false;
  }
}

// The repository returns the most recent actions first. Replay oldest first so
// a fresh edit clears redo, even when older entries have fallen out of the window.
export function historyStacks<T extends HistoryRow>(rows: readonly T[]) {
  const actions = new Map<string, T>();
  const undo: T[] = [];
  const redo: T[] = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (!isReversibleHistoryRow(row)) continue;
    if (REVERSIBLE_ACTION_TYPES.has(row.action_type)) {
      actions.set(row.id, row);
      undo.push(row);
      redo.length = 0;
      continue;
    }
    try {
      const action = actions.get(JSON.parse(row.payload_json)?.actionId);
      if (!action) continue;
      const isUndo = row.action_type === "action_undone";
      const source = isUndo ? undo : redo;
      const index = source.lastIndexOf(action);
      if (index >= 0) source.splice(index, 1);
      (isUndo ? redo : undo).push(action);
    } catch {
      // Malformed audit rows remain recorded but cannot affect active history.
    }
  }
  return { undo: undo.slice(-10).reverse(), redo: redo.slice(-10).reverse() };
}
