import assert from "node:assert/strict";
import test from "node:test";
import { historyStacks, isReversibleHistoryRow } from "../shared/action-history.ts";

const action = (id) => ({ id, action_type: "token_moved", payload_json: "{}" });
const history = (id, actionType, actionId) => ({ id, action_type: actionType, payload_json: JSON.stringify({ actionId }) });

test("builds independent undo and redo stacks in normal editor order", () => {
  const rows = [
    action("a"), action("b"), action("c"),
    history("u-c", "action_undone", "c"),
    history("u-b", "action_undone", "b"),
  ];
  assert.deepEqual(historyStacks([...rows].reverse()), {
    undo: ["a"].map(action),
    redo: ["b", "c"].map(action),
  });
});

test("redo restores undo order and a new action clears remaining redo", () => {
  const redone = [
    action("a"), action("b"), action("c"),
    history("u-c", "action_undone", "c"),
    history("u-b", "action_undone", "b"),
    history("r-b", "action_redone", "b"),
  ];
  assert.deepEqual(historyStacks([...redone].reverse()), {
    undo: ["b", "a"].map(action),
    redo: ["c"].map(action),
  });
  assert.deepEqual(historyStacks([...redone, action("d")].reverse()), {
    undo: ["d", "b", "a"].map(action),
    redo: [],
  });
});

test("only durable drawings are reversible annotations", () => {
  const row = (annotationType) => ({
    id: annotationType,
    action_type: "annotation_added",
    payload_json: JSON.stringify({ annotation: { annotationType } }),
  });

  assert.equal(isReversibleHistoryRow(row("drawing")), true);
  assert.equal(isReversibleHistoryRow(row("ping")), false);
  assert.equal(isReversibleHistoryRow(row("spotlight")), false);
  assert.equal(isReversibleHistoryRow(row("neon-spotlight")), false);
  assert.equal(isReversibleHistoryRow({ ...row("broken"), payload_json: "{" }), false);
});

test("a bounded nonempty durable clear snapshot is reversible", () => {
  const row = (annotations) => ({
    id: "clear",
    action_type: "annotations_cleared",
    payload_json: JSON.stringify({ annotations }),
  });
  assert.equal(isReversibleHistoryRow(row([{ annotationType: "drawing" }])), true);
  assert.equal(isReversibleHistoryRow(row([])), false);
  assert.equal(isReversibleHistoryRow(row([{ annotationType: "ping" }])), false);
  assert.equal(isReversibleHistoryRow({ ...row([]), payload_json: "{" }), false);
});

test("history exposes ten steps and ignores malformed, expired and unknown entries", () => {
  const edits = Array.from({ length: 12 }, (_, index) => action(String(index)));
  const rows = [
    history("orphan", "action_undone", "missing"),
    { ...history("broken", "action_redone"), payload_json: "{" },
    { id: "ping", action_type: "annotation_added", payload_json: '{"annotationType":"ping"}' },
    ...edits,
  ];
  assert.deepEqual(historyStacks(rows), { undo: edits.slice(0, 10), redo: [] });
});
