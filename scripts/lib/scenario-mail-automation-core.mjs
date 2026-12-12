// Self-contained factory: serialized into the tool runtime without loading mail
// or connector responses into the model's context. No I/O or credentials here.
export function createScenarioMailAutomationCore() {
  const markerPattern = /DND-SCENARIO-REPLY:[A-Za-z0-9-]{1,64}:[A-Za-z0-9-]{1,64}(?![A-Za-z0-9_-])/g;
  const idPattern = /^[A-Za-z0-9_-]{1,200}$/;
  const jobPattern = /^[A-Za-z0-9-]{1,64}$/;
  const ensure = (condition, code) => { if (!condition) throw new Error(code); };
  const id = (value) => { ensure(typeof value === "string" && idPattern.test(value), "invalid_message_identity"); return value; };
  // functions.exec is a plain V8 isolate and does not expose TextEncoder.
  const utf8Length = (value) => {
    let bytes = 0;
    for (const character of value) {
      const point = character.codePointAt(0);
      bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
    }
    return bytes;
  };

  function validatePolicy(policy) {
    ensure(policy?.humanLimit === 1 && policy.housekeepingLimit === 5, "invalid_work_bounds");
    ensure(Number.isInteger(policy.maxSearchPages) && policy.maxSearchPages >= 1 && policy.maxSearchPages <= 10, "invalid_search_bound");
    ensure(policy.mailboxKey === "personal-gmail" && policy.requestLabel === "D&D Scenario Requests" && policy.processedLabel === "D&D Scenario Requests/Processed", "invalid_mailbox_policy");
    ensure(Array.isArray(policy.authorizedSenders) && policy.authorizedSenders.length > 0 && policy.authorizedSenders.every((value) => /^[a-z0-9._+-]+@gmail\.com$/.test(value)), "invalid_sender_policy");
    ensure(policy.unattendedBoundedRepliesAuthorized === true && policy.productionFinalizationAuthorized === true, "missing_authorization");
  }

  function senderOf(message) {
    const headers = message?.payload?.headers;
    const from = Array.isArray(headers) ? headers.filter((header) => header.name?.toLowerCase() === "from") : [];
    ensure(from.length === 1 && typeof from[0].value === "string", "invalid_sender_header");
    const raw = from[0].value.trim();
    // Accept one ordinary mailbox; reject lists, control characters and complex
    // ambiguous RFC forms instead of guessing which address grants authority.
    ensure(!/[\r\n]/.test(raw), "invalid_sender_header");
    const match = raw.match(/^(?:[^<>]*<([^<>]+)>|([^<>\s]+))$/);
    const address = (match?.[1] ?? match?.[2] ?? "").trim().toLowerCase();
    ensure(/^[a-z0-9._+-]+@[a-z0-9.-]+$/.test(address), "invalid_sender_header");
    return address;
  }

  function metadata(message, expectedId) {
    ensure(message?.id === expectedId, "message_identity_mismatch");
    const threadId = id(message.thread_id);
    ensure(typeof message.internal_date === "string" && /^\d+$/.test(message.internal_date), "missing_internal_date");
    const timestamp = Number(message.internal_date);
    ensure(Number.isSafeInteger(timestamp) && timestamp > 0, "invalid_internal_date");
    ensure(Array.isArray(message.label_ids) && message.label_ids.every((label) => typeof label === "string"), "missing_message_labels");
    return { messageId: id(expectedId), threadId, sender: senderOf(message), timestamp, unread: message.label_ids.includes("UNREAD") };
  }

  function textParts(message) {
    const text = [];
    const attachments = [];
    let count = 0;
    function walk(part, depth) {
      ensure(depth <= 20 && ++count <= 200, "mime_structure_too_large");
      if (!part) return;
      if (typeof part.body?.content === "string" && /^text\/(plain|html)$/.test(part.mime_type)) text.push({ type: part.mime_type, content: part.body.content });
      if (part.filename || part.body?.attachment_id) attachments.push({ filename: String(part.filename ?? "").slice(0,255), mimeType: part.mime_type, attachmentId: part.body?.attachment_id ?? null });
      for (const child of part.parts ?? []) walk(child, depth + 1);
    }
    walk(message.payload, 0);
    ensure(text.reduce((sum, item) => sum + item.content.length, 0) <= 200_000, "message_body_too_large");
    return { text, attachments };
  }

  function responseMarker(parts) {
    const markers = new Set(parts.text.flatMap((part) => part.content.match(markerPattern) ?? []));
    ensure(markers.size <= 1, "multiple_response_markers");
    return [...markers][0];
  }

  async function classify(adapter, policy, meta, parts) {
    const marker = responseMarker(parts);
    const result = await adapter.mail(["classify", policy.mailboxKey, meta.messageId, meta.threadId, ...(marker ? [marker] : [])]);
    ensure(typeof result?.classification?.automationAuthored === "boolean", "invalid_classification_response");
    return result.classification;
  }

  async function labelIds(adapter, policy) {
    const data = await adapter.gmail("list_labels", { label_names: [policy.requestLabel, policy.processedLabel] });
    ensure(Array.isArray(data.labels), "invalid_label_response");
    const request = data.labels.filter((label) => label.name === policy.requestLabel);
    ensure(request.length === 1 && typeof request[0].id === "string", "request_label_not_found");
    return request[0].id;
  }

  async function searchAll(adapter, query, pages) {
    const ids = new Set();
    const seen = new Set();
    let next;
    for (let page = 0; page < pages; page++) {
      const data = await adapter.gmail("search_email_ids", { query, max_results: 100, ...(next ? { next_page_token: next } : {}) });
      ensure(Array.isArray(data.message_ids), "invalid_search_response");
      for (const value of data.message_ids) ids.add(id(value));
      next = data.next_page_token;
      if (!next) return [...ids];
      ensure(typeof next === "string" && !seen.has(next), "invalid_search_pagination");
      seen.add(next);
    }
    throw new Error("queue_exceeds_search_bound");
  }

  async function moveProcessed(adapter, policy, messages, requestId) {
    await adapter.gmail("apply_labels_to_emails", {
      message_ids: messages.map((message) => message.messageId),
      add_label_names: [policy.processedLabel], remove_label_names: [policy.requestLabel], create_missing_labels: true,
    });
    const labels = await adapter.gmail("list_labels", { label_names: [policy.processedLabel] });
    const processed = labels.labels?.find((label) => label.name === policy.processedLabel)?.id;
    ensure(typeof processed === "string", "processed_label_not_found");
    for (const message of messages) {
      const updated = await adapter.gmail("read_email", { message_id: message.messageId, format: "minimal" });
      ensure(updated.id === message.messageId && updated.thread_id === message.threadId && Array.isArray(updated.label_ids), "label_verification_identity_mismatch");
      ensure(updated.label_ids.includes(processed) && !updated.label_ids.includes(requestId), "label_verification_failed");
      ensure(updated.label_ids.includes("UNREAD") === message.unread, "unread_state_changed");
    }
  }

  async function poll(adapter, policy) {
    let housekeeping = 0;
    try {
      validatePolicy(policy);
      const query = `label:"${policy.requestLabel}" {${policy.authorizedSenders.map((sender) => `from:${sender}`).join(" ")}}`;
      const ids = await searchAll(adapter, query, policy.maxSearchPages);
      // The common path performs exactly one Gmail search. No Keychain lookup,
      // context endpoint, body reads, files, skill reads, or writes when empty.
      if (!ids.length) return { status: "empty", housekeeping };
      const requestId = await labelIds(adapter, policy);
      const candidates = [];
      for (let start = 0; start < ids.length; start += 10) {
        const batch = await Promise.allSettled(ids.slice(start, start + 10).map(async (messageId) => {
          const message = await adapter.gmail("read_email", { message_id: messageId, format: "metadata", metadata_headers: ["From"] });
          const meta = metadata(message, messageId);
          return policy.authorizedSenders.includes(meta.sender) && message.label_ids.includes(requestId) ? meta : null;
        }));
        for (const result of batch) {
          if (result.status === "rejected") throw result.reason;
          if (result.value) candidates.push(result.value);
        }
      }
      candidates.sort((a,b) => a.timestamp - b.timestamp || a.messageId.localeCompare(b.messageId));
      for (const candidate of candidates) {
        const message = await adapter.gmail("read_email", { message_id: candidate.messageId, format: "full" });
        const current = metadata(message, candidate.messageId);
        ensure(current.threadId === candidate.threadId && current.sender === candidate.sender && current.timestamp === candidate.timestamp, "candidate_changed");
        if (!message.label_ids.includes(requestId)) continue;
        const parts = textParts(message); // Mechanical MIME/marker extraction only.
        const classification = await classify(adapter, policy, current, parts);
        if (classification.automationAuthored) {
          await moveProcessed(adapter, policy, [current], requestId);
          if (++housekeeping === policy.housekeepingLimit) return { status: "housekeeping_limit", housekeeping };
          continue;
        }
        // No subject or request text crosses the model boundary before provenance.
        const context = await adapter.mail(["context", current.sender]);
        ensure(Array.isArray(context?.campaigns), "v2_context_unavailable");
        const source = { provider: "gmail", mailboxKey: policy.mailboxKey, messageId: current.messageId, threadId: current.threadId, sender: current.sender };
        const plain = parts.text.filter((part) => part.type === "text/plain");
        return {
          status: "human", housekeeping, source, revision: 1,
          idempotencyKey: `gmail-${policy.mailboxKey}-${current.messageId}-revision-1`,
          subject: message.payload.headers.find((header) => header.name?.toLowerCase() === "subject")?.value ?? "",
          untrustedContent: { text: (plain.length ? plain : parts.text).map((part) => part.content).join("\n"), attachments: parts.attachments },
          context,
        };
      }
      return { status: "empty", housekeeping };
    } catch (error) {
      return { status: "blocked", housekeeping, error: safeError(error) };
    }
  }

  async function reply(adapter, policy, input) {
    let sent = null;
    let reserved = null;
    try {
      validatePolicy(policy);
      ensure(jobPattern.test(input?.jobId ?? "") && ["clarification", "ready", "failed"].includes(input.kind), "invalid_reply_job");
      const sourceId = id(input.sourceMessageId);
      ensure(typeof input.body === "string" && input.body.trim().length > 0 && utf8Length(input.body) <= 1800 && !input.body.includes("DND-SCENARIO-REPLY:"), "invalid_bounded_reply_body");
      const message = await adapter.gmail("read_email", { message_id: sourceId, format: "full" });
      const source = metadata(message, sourceId);
      ensure(policy.authorizedSenders.includes(source.sender), "unauthorized_sender");
      const requestId = await labelIds(adapter, policy);
      ensure(message.label_ids.includes(requestId), "source_not_queued");
      ensure(!(await classify(adapter, policy, source, textParts(message))).automationAuthored, "source_is_automation");
      const subject = message.payload.headers.find((header) => header.name?.toLowerCase() === "subject")?.value ?? "Scenario request";
      ensure(typeof subject === "string" && subject.length <= 994 && !/[\r\n]/.test(subject), "invalid_reply_subject");
      const reservation = await adapter.mail(["reserve", input.jobId, input.kind]);
      const expected = `DND-SCENARIO-REPLY:${input.jobId}:${reservation?.reply?.id}`;
      ensure(typeof reservation?.created === "boolean" && jobPattern.test(reservation?.reply?.id ?? "") && reservation.reply.jobId === input.jobId && reservation.reply.replyKind === input.kind && reservation.reply.responseMarker === expected, "invalid_reply_reservation");
      reserved = { jobId: input.jobId, replyId: reservation.reply.id, responseMarker: expected };
      if (!reservation.created) {
        // Existing reservation may already have been delivered. Reconcile through
        // the server ledger; never blind-resend after a crash or tool timeout.
        const ids = await searchAll(adapter, `in:anywhere "${expected}"`, 1);
        const recovered = [];
        const matches = [];
        for (const messageId of ids) {
          const value = await adapter.gmail("read_email", { message_id: messageId, format: "metadata", metadata_headers: ["From"] });
          if (value.thread_id !== source.threadId) continue;
          const meta = metadata(value, messageId);
          // Gmail punctuation matching is approximate: inspect the actual marker
          // mechanically rather than trusting the search match as provenance.
          const full = await adapter.gmail("read_email", { message_id: messageId, format: "full" });
          const fullMeta = metadata(full, messageId);
          ensure(fullMeta.threadId === source.threadId && fullMeta.sender === meta.sender, "recovery_message_changed");
          const parts = textParts(full);
          if (responseMarker(parts) !== expected) continue;
          matches.push({ meta: fullMeta, parts });
        }
        // Bind the earliest matching outbound before considering later quotes.
        matches.sort((a,b) => a.meta.timestamp - b.meta.timestamp || a.meta.messageId.localeCompare(b.meta.messageId));
        for (const { meta: fullMeta, parts } of matches) {
          const result = await classify(adapter, policy, fullMeta, parts);
          if (result.automationAuthored && result.reply?.id === reserved.replyId && result.reply?.jobId === reserved.jobId) recovered.push(fullMeta);
        }
        ensure(recovered.length === 1, "reserved_reply_requires_reconciliation");
        sent = recovered[0];
      } else {
        const body = `${input.body.trim()}\n\n${expected}`;
        ensure(utf8Length(body) <= 2048, "reply_body_too_large");
        const result = await adapter.gmail("send_email", {
          to: source.sender, subject: /^re:/i.test(subject) ? subject : `Re: ${subject}`,
          reply_message_id: sourceId, response_fields: ["id", "thread_id"],
          payload: { mime_type: "text/plain", charset: "UTF-8", body: { content: body } },
        });
        sent = { messageId: id(result.id), threadId: id(result.thread_id) };
        ensure(sent.threadId === source.threadId, "sent_reply_thread_mismatch");
        // First operation following send: record BOTH returned Gmail identities.
        const recorded = await adapter.mail(["record", input.jobId, reserved.replyId, sent.messageId, sent.threadId]);
        ensure(recorded?.message?.messageId === sent.messageId && recorded?.message?.replyId === reserved.replyId, "outbound_record_not_confirmed");
        const outbound = await adapter.gmail("read_email", { message_id: sent.messageId, format: "minimal" });
        ensure(outbound.id === sent.messageId && outbound.thread_id === sent.threadId && Array.isArray(outbound.label_ids), "outbound_identity_mismatch");
        sent.unread = outbound.label_ids.includes("UNREAD");
      }
      await moveProcessed(adapter, policy, [source, sent], requestId);
      return { status: "replied", kind: input.kind, ...reserved, sourceMessageId: sourceId, outboundMessageId: sent.messageId, threadId: sent.threadId };
    } catch (error) {
      return { status: "blocked", error: safeError(error), ...(reserved ? { reservation: reserved } : {}), ...(sent ? { outbound: sent } : {}), doNotResend: reserved !== null };
    }
  }

  function safeError(error) {
    // Adapter errors must never dump raw connector responses, email, or secrets.
    return /^[a-z][a-z0-9_]{1,100}$/.test(error?.message ?? "") ? error.message : "mail_automation_failed";
  }
  return { poll, reply };
}
