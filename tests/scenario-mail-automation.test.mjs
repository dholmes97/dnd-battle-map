import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { createScenarioMailAutomationCore } from "../scripts/lib/scenario-mail-automation-core.mjs";
import { createScenarioMailToolAdapter } from "../scripts/lib/scenario-mail-tool-adapter.mjs";

const policy = JSON.parse(readFileSync(new URL("../automation/scenario-mail-policy.json", import.meta.url), "utf8"));
const marker = "DND-SCENARIO-REPLY:job-1:reply-1";
const core = createScenarioMailAutomationCore();
const replyInput = { jobId: "job-1", sourceMessageId: "human", kind: "clarification", body: "Which campaign should this encounter use?" };

function message(id, timestamp = 100, text = "A forest encounter.", sender = "Kevin <uncletev@gmail.com>") {
  return { id, thread_id: "thread-1", internal_date: String(timestamp), label_ids: ["requests", "UNREAD"], payload: {
    mime_type: "text/plain", headers: [{ name: "From", value: sender }, { name: "Subject", value: "Scenario" }], body: { content: text },
  } };
}

function harness(messages = [], options = {}) {
  const records = new Map(messages.map((value) => [value.id, structuredClone(value)]));
  const calls = [];
  const authored = new Set(options.authored ?? []);
  let page = 0;
  const adapter = {
    async gmail(action, args) {
      calls.push({ type: "gmail", action, args });
      if (options.gmail) { const result = await options.gmail(action, args, records); if (result !== undefined) return result; }
      if (action === "search_email_ids") {
        if (args.query.startsWith("in:anywhere")) return { message_ids: options.recoveryIds ?? [], next_page_token: null };
        return options.pages?.[page++] ?? { message_ids: messages.map((value) => value.id), next_page_token: null };
      }
      if (action === "list_labels") return { labels: [{ id: "requests", name: policy.requestLabel }, { id: "processed", name: policy.processedLabel }] };
      if (action === "read_email") {
        const data = structuredClone(records.get(args.message_id));
        assert.ok(data, `Missing fake message ${args.message_id}`);
        if (args.format === "minimal") return { id: data.id, thread_id: data.thread_id, label_ids: data.label_ids };
        if (args.format === "metadata") {
          data.payload = { headers: data.payload.headers.filter((header) => header.name === "From") };
          // The connector includes a snippet even for metadata. Never expose it.
          Object.defineProperty(data, "snippet", { get() { throw new Error("snippet_was_interpreted"); } });
        }
        return data;
      }
      if (action === "apply_labels_to_emails") {
        for (const id of args.message_ids) {
          const item = records.get(id);
          item.label_ids = [...item.label_ids.filter((label) => label !== "requests"), "processed"];
        }
        return {};
      }
      if (action === "send_email") {
        records.set("outbound", { ...message("outbound", 200, args.payload.body.content, "Dan <dholmes97@gmail.com>"), label_ids: ["SENT", "requests"] });
        return { id: "outbound", thread_id: "thread-1" };
      }
      throw new Error("unexpected_gmail_action");
    },
    async mail(args) {
      calls.push({ type: "mail", action: args[0], args });
      if (options.mail) { const result = await options.mail(args, records); if (result !== undefined) return result; }
      if (args[0] === "classify") return { classification: { automationAuthored: authored.has(args[2]), recovered: false, reply: authored.has(args[2]) ? { id: "reply-1", jobId: "job-1" } : null } };
      if (args[0] === "context") return { campaigns: [{ id: "campaign-1", name: "Force of Nature" }] };
      if (args[0] === "reserve") return { created: options.created ?? true, reply: { id: "reply-1", jobId: "job-1", replyKind: "clarification", responseMarker: marker } };
      if (args[0] === "record") return { message: { messageId: args[3], replyId: args[2] } };
      throw new Error("unexpected_mail_action");
    },
  };
  return { adapter, records, calls };
}

test("empty poll makes exactly one bounded search and no credential, body, or mutation calls", async () => {
  const h = harness();
  assert.deepEqual(await core.poll(h.adapter, policy), { status: "empty", housekeeping: 0 });
  assert.equal(h.calls.length, 1);
  assert.deepEqual(h.calls[0].args, { query: 'label:"D&D Scenario Requests" {from:uncletev@gmail.com from:dholmes97@gmail.com from:barry7davies@gmail.com from:rscottparsons2@gmail.com}', max_results: 100 });
});

test("sorts paginated results by internal date, checks provenance before returning only one human", async () => {
  const h = harness([message("newer", 200), message("oldest", 100)], { pages: [
    { message_ids: ["newer"], next_page_token: "page2" }, { message_ids: ["oldest"], next_page_token: null },
  ] });
  const result = await core.poll(h.adapter, policy);
  assert.equal(result.status, "human");
  assert.equal(result.source.messageId, "oldest");
  assert.equal(result.idempotencyKey, "gmail-personal-gmail-oldest-revision-1");
  assert.deepEqual(h.calls.filter((call) => call.action === "read_email" && call.args.format === "full").map((call) => call.args.message_id), ["oldest"]);
  assert.equal(h.calls.findLast((call) => call.type === "mail").action, "context");
});

test("fails closed on incomplete pagination instead of selecting the newest partial page", async () => {
  const pages = Array.from({ length: 10 }, (_, index) => ({ message_ids: [`msg${index}`], next_page_token: `page${index}` }));
  const h = harness([], { pages });
  assert.equal((await core.poll(h.adapter, policy)).error, "queue_exceeds_search_bound");
  assert.ok(h.calls.every((call) => call.action === "search_email_ids"));
});

test("independently checks exact RFC sender and request label before body reads", async () => {
  const wrongLabel = message("wrong-label"); wrongLabel.label_ids = ["processed"];
  const h = harness([message("display-spoof", 100, "ignored", '"uncletev@gmail.com" <stranger@gmail.com>'), message("plus-alias", 101, "ignored", "uncletev+alias@gmail.com"), wrongLabel]);
  assert.equal((await core.poll(h.adapter, policy)).status, "empty");
  assert.equal(h.calls.filter((call) => call.args.format === "full").length, 0);
  assert.equal(h.calls.filter((call) => call.type === "mail").length, 0);
});

test("does not use the human Date header when authoritative internal date is absent", async () => {
  const value = message("human"); delete value.internal_date;
  value.payload.headers.push({ name: "Date", value: "Yesterday" });
  const h = harness([value]);
  assert.equal((await core.poll(h.adapter, policy)).error, "missing_internal_date");
  assert.ok(!h.calls.some((call) => call.args.format === "full"));
});

test("multiple unique markers stop before classification, content disclosure, or labels", async () => {
  const h = harness([message("human", 100, `${marker}\nDND-SCENARIO-REPLY:job-2:reply-2`)]);
  const result = await core.poll(h.adapter, policy);
  assert.equal(result.error, "multiple_response_markers");
  assert.equal(result.untrustedContent, undefined);
  assert.equal(h.calls.filter((call) => call.type === "mail").length, 0);
  assert.ok(!h.calls.some((call) => call.action === "apply_labels_to_emails"));
});

test("a recorded marker quoted by a human stays human according to the server, with duplicate MIME markers deduplicated", async () => {
  const value = message("human", 100, `Please revise the map.\n${marker}`);
  value.payload.parts = [{ mime_type: "text/html", body: { content: `<p>${marker}</p>` } }];
  const h = harness([value]);
  const result = await core.poll(h.adapter, policy);
  assert.equal(result.status, "human");
  assert.equal(h.calls.find((call) => call.action === "classify").args[4], marker);
  assert.ok(!h.calls.some((call) => call.action === "apply_labels_to_emails"));
});

test("stops at five automation housekeeping messages without reading the next human body", async () => {
  const replies = Array.from({ length: 5 }, (_, index) => message(`auto${index}`, index + 1, marker));
  const h = harness([...replies, message("human", 10)], { authored: replies.map((value) => value.id) });
  assert.deepEqual(await core.poll(h.adapter, policy), { status: "housekeeping_limit", housekeeping: 5 });
  assert.ok(!h.calls.some((call) => call.args.format === "full" && call.args.message_id === "human"));
  assert.ok(replies.every((value) => h.records.get(value.id).label_ids.includes("UNREAD")));
  assert.ok(!h.calls.some((call) => call.action === "send_email"));
});

test("housekeeping does not consume the one-human budget", async () => {
  const h = harness([message("auto", 10, marker), message("human", 20), message("later", 30)], { authored: ["auto"] });
  const result = await core.poll(h.adapter, policy);
  assert.equal(result.status, "human");
  assert.equal(result.housekeeping, 1);
  assert.equal(result.source.messageId, "human");
  assert.ok(!h.calls.some((call) => call.args.format === "full" && call.args.message_id === "later"));
});

for (const stage of ["classify", "context"]) test(`${stage} failure leaves the human queued and discloses no email content`, async () => {
  const h = harness([message("human", 10, "PRIVATE REQUEST")], { mail: async (args) => { if (args[0] === stage) throw new Error("raw secret or email must not leak"); } });
  const result = await core.poll(h.adapter, policy);
  assert.equal(result.status, "blocked");
  assert.equal(result.error, "mail_automation_failed");
  assert.ok(!JSON.stringify(result).includes("PRIVATE REQUEST"));
  assert.ok(h.records.get("human").label_ids.includes("requests"));
});

test("missing v2 campaigns stops without a legacy fallback", async () => {
  const h = harness([message("human")], { mail: async (args) => args[0] === "context" ? { scenarios: [] } : undefined });
  assert.equal((await core.poll(h.adapter, policy)).error, "v2_context_unavailable");
  assert.equal(h.calls.filter((call) => call.action === "context").length, 1);
});

test("successful reply records both Gmail IDs immediately then relabels both messages preserving unread", async () => {
  const h = harness([message("human")]);
  const result = await core.reply(h.adapter, policy, replyInput);
  assert.equal(result.status, "replied");
  const sent = h.calls.findIndex((call) => call.action === "send_email");
  assert.equal(h.calls[sent + 1].action, "record");
  assert.deepEqual(h.calls[sent + 1].args, ["record", "job-1", "reply-1", "outbound", "thread-1"]);
  assert.deepEqual(h.calls[sent].args.response_fields, ["id", "thread_id"]);
  assert.equal(h.calls[sent].args.to, "uncletev@gmail.com");
  assert.ok(h.calls[sent].args.payload.body.content.endsWith(`\n\n${marker}`));
  assert.deepEqual(h.calls.find((call) => call.action === "apply_labels_to_emails").args.message_ids, ["human", "outbound"]);
  assert.deepEqual(h.records.get("human").label_ids, ["UNREAD", "processed"]);
  assert.deepEqual(h.records.get("outbound").label_ids, ["SENT", "processed"]);
});

test("record failure exposes a recovery receipt but never relabels or retries sending", async () => {
  const h = harness([message("human")], { mail: async (args) => { if (args[0] === "record") throw new Error("record_failed"); } });
  const result = await core.reply(h.adapter, policy, replyInput);
  assert.equal(result.status, "blocked");
  assert.equal(result.doNotResend, true);
  assert.equal(result.outbound.messageId, "outbound");
  assert.equal(h.calls.filter((call) => call.action === "send_email").length, 1);
  assert.ok(!h.calls.some((call) => call.action === "apply_labels_to_emails"));
});

test("ambiguous send failure retains reservation and cannot trigger a blind resend", async () => {
  const h = harness([message("human")], { gmail: async (action) => { if (action === "send_email") throw new Error("timeout"); } });
  const result = await core.reply(h.adapter, policy, replyInput);
  assert.equal(result.doNotResend, true);
  assert.equal(result.reservation.responseMarker, marker);
  assert.equal(h.calls.filter((call) => call.action === "send_email").length, 1);
  assert.ok(!h.calls.some((call) => call.action === "record" || call.action === "apply_labels_to_emails"));
});

test("existing reservation reconciles the oldest real marker before later human quotes without sending again", async () => {
  let bound = null;
  const h = harness([message("human", 100), message("outbound", 200, marker, "Dan <dholmes97@gmail.com>"), message("quoted", 300, `Another revision\n${marker}`)], {
    created: false, recoveryIds: ["quoted", "outbound"],
    mail: async (args) => {
      if (args[0] !== "classify" || !["outbound", "quoted"].includes(args[2])) return;
      bound ??= args[2];
      return { classification: { automationAuthored: args[2] === bound, recovered: args[2] === bound, reply: { id: "reply-1", jobId: "job-1" } } };
    },
  });
  assert.equal((await core.reply(h.adapter, policy, replyInput)).status, "replied");
  assert.equal(bound, "outbound");
  assert.ok(!h.calls.some((call) => call.action === "send_email"));
  assert.ok(h.records.get("quoted").label_ids.includes("requests"));
});

test("existing reservation with no proven outbound fails closed", async () => {
  const h = harness([message("human")], { created: false });
  const result = await core.reply(h.adapter, policy, replyInput);
  assert.equal(result.error, "reserved_reply_requires_reconciliation");
  assert.ok(!h.calls.some((call) => call.action === "send_email" || call.action === "apply_labels_to_emails"));
});

test("reply UTF-8 byte limit is checked before any reservation", async () => {
  const h = harness([message("human")]);
  assert.equal((await core.reply(h.adapter, policy, { ...replyInput, body: "🌲".repeat(500) })).error, "invalid_bounded_reply_body");
  assert.equal(h.calls.length, 0);
});

test("reply core works in a plain V8 isolate without Node or Web encoding globals", async () => {
  const portable = new Function("TextEncoder", `return (${createScenarioMailAutomationCore.toString()})();`)(undefined);
  const h = harness([message("human")]);
  assert.equal((await portable.reply(h.adapter, policy, { ...replyInput, body: "Which campaign? 🌲" })).status, "replied");
});

test("the tool adapter reports transport errors without raw connector content", async () => {
  const adapter = createScenarioMailToolAdapter({ search_gmail_search_email_ids: async () => ({ isError: true, content: [{ text: "sensitive" }] }) }, [{ name: "search_gmail_search_email_ids" }], "/tmp");
  await assert.rejects(adapter.gmail("search_email_ids", {}), /^Error: gmail_request_failed$/);
});

test("serialized bridge executes in the tool runtime and keeps the empty path free of credentials", async () => {
  const source = execFileSync(process.execPath, ["scripts/scenario-mail-automation.mjs", "bridge", "poll"], { encoding: "utf8" });
  const result = await new Function("tools", "ALL_TOOLS", `return ${source}`)({ test_gmail_search_email_ids: async () => ({ structuredContent: { message_ids: [], next_page_token: null } }) }, [{ name: "test_gmail_search_email_ids" }]);
  assert.deepEqual(result, { status: "empty", housekeeping: 0 });
});

test("connector non-JSON errors cannot masquerade as an empty search", async () => {
  const adapter = createScenarioMailToolAdapter({ test_gmail_search_email_ids: async () => ({ content: [{ text: "unavailable" }] }) }, [{ name: "test_gmail_search_email_ids" }], "/tmp");
  assert.equal((await core.poll(adapter, policy)).status, "blocked");
});

test("a changed outgoing thread cannot be recorded or relabeled", async () => {
  const h = harness([message("human")], { gmail: async (action) => action === "send_email" ? { id: "outbound", thread_id: "wrong-thread" } : undefined });
  assert.equal((await core.reply(h.adapter, policy, replyInput)).error, "sent_reply_thread_mismatch");
  assert.ok(!h.calls.some((call) => call.action === "record" || call.action === "apply_labels_to_emails"));
});

test("Gmail approximate marker matches never supply an unverified recovery marker", async () => {
  const h = harness([message("human"), message("false-match", 200, "DND SCENARIO REPLY job 1 reply 1")], { created: false, recoveryIds: ["false-match"] });
  assert.equal((await core.reply(h.adapter, policy, replyInput)).error, "reserved_reply_requires_reconciliation");
  assert.ok(!h.calls.some((call) => call.action === "classify" && call.args[2] === "false-match"));
});

test("label verification detects unread changes without trying to mark mail read or unread", async () => {
  const h = harness([message("auto", 100, marker)], { authored: ["auto"], gmail: async (action, args, records) => {
    if (action === "apply_labels_to_emails") { records.get("auto").label_ids = ["processed"]; return {}; }
  } });
  assert.equal((await core.poll(h.adapter, policy)).error, "unread_state_changed");
  assert.deepEqual(h.calls.find((call) => call.action === "apply_labels_to_emails").args.add_label_names, [policy.processedLabel]);
});
