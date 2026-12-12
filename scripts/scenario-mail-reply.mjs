#!/usr/bin/env node

import { fail, provisioningClient } from "./lib/provisioning-client.mjs";

const request = provisioningClient(30_000, "Provisioning mail request");
function apiJson(path, body, method = "POST") {
  return request(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

const [command, ...arguments_] = process.argv.slice(2);
let result;
if (command === "context") {
  const [sender, campaignId, scenarioCode, mailboxKey, threadId] = arguments_;
  if (!sender || arguments_.length > 5) usageFailure();
  result = await apiJson("/api/scenario-provisioning/context", { sender, ...(campaignId ? { campaignId } : {}), ...(scenarioCode && scenarioCode !== "-" ? { scenarioCode } : {}), ...(mailboxKey ? { mailboxKey, threadId } : {}) });
} else if (command === "status") {
  requireArguments(command, arguments_, 1);
  result = await apiJson(`/api/scenario-provisioning/jobs/${encodeURIComponent(arguments_[0])}`, undefined, "GET");
} else if (command === "reserve") {
  const [jobId, kind] = arguments_;
  requireArguments(command, arguments_, 2);
  result = await apiJson(`/api/scenario-provisioning/jobs/${encodeURIComponent(jobId)}/mail-replies`, { kind });
} else if (command === "record") {
  const [jobId, replyId, messageId, threadId] = arguments_;
  requireArguments(command, arguments_, 4);
  result = await apiJson(
    `/api/scenario-provisioning/jobs/${encodeURIComponent(jobId)}/mail-replies/${encodeURIComponent(replyId)}/messages`,
    { messageId, threadId },
  );
} else if (command === "classify") {
  const [mailboxKey, messageId, threadId, responseMarker] = arguments_;
  if (arguments_.length < 3 || arguments_.length > 4) usageFailure();
  result = await apiJson("/api/scenario-provisioning/mail-messages/classify", {
    mailboxKey,
    messageId,
    threadId,
    ...(responseMarker ? { responseMarker } : {}),
  });
} else {
  usageFailure();
}

console.log(JSON.stringify(result, null, 2));

function requireArguments(commandName, values, count) {
  if (values.length !== count || values.some((value) => !value)) usageFailure(commandName);
}

function usageFailure() {
  fail([
    "Usage:",
    "  npm run scenario:mail-reply -- context <sender> [campaignId] [scenarioCode|-] [mailboxKey threadId]",
    "  npm run scenario:mail-reply -- status <jobId>",
    "  npm run scenario:mail-reply -- reserve <jobId> <clarification|ready|failed>",
    "  npm run scenario:mail-reply -- record <jobId> <replyId> <gmailMessageId> <gmailThreadId>",
    "  npm run scenario:mail-reply -- classify <mailboxKey> <gmailMessageId> <gmailThreadId> [responseMarker]",
  ].join("\n"));
}
