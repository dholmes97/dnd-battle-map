import { manifest as baseManifest } from "./fixtures/provisioning.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { withDatabase } from "./fixtures/d1.mjs";

import { handleScenarioProvisioningApi } from "../worker/scenario-provisioning-api.ts";

const token = "test-scenario-provisioning-token-000001";

test("mail provenance API prevents an allowlisted self-reply from becoming a scenario revision", async () => {
  await withDatabase(async (db) => {
    const environment = {
      DB: db,
      SCENARIO_PROVISIONING_TOKEN: token,
      SCENARIO_PROVISIONING_SENDERS: "uncletev@gmail.com,dholmes97@gmail.com",
    };
    const createdResponse = await handleScenarioProvisioningApi(
      jsonRequest("http://localhost/api/scenario-provisioning/jobs", manifest()),
      environment,
    );
    assert.equal(createdResponse.status, 201);
    const jobId = (await createdResponse.json()).job.id;

    const transitioned = await handleScenarioProvisioningApi(
      jsonRequest(`http://localhost/api/scenario-provisioning/jobs/${jobId}`, { status: "needs_clarification", summary: "Need one answer." }, "PATCH"),
      environment,
    );
    assert.equal(transitioned.status, 200);

    const reservedResponse = await handleScenarioProvisioningApi(
      jsonRequest(`http://localhost/api/scenario-provisioning/jobs/${jobId}/mail-replies`, { kind: "clarification" }),
      environment,
    );
    assert.equal(reservedResponse.status, 201);
    const reply = (await reservedResponse.json()).reply;
    assert.match(reply.responseMarker, /^DND-SCENARIO-REPLY:/);

    const recordedResponse = await handleScenarioProvisioningApi(
      jsonRequest(`http://localhost/api/scenario-provisioning/jobs/${jobId}/mail-replies/${reply.id}/messages`, { messageId: "dan-automation-reply-1", threadId: "self-thread" }),
      environment,
    );
    assert.equal(recordedResponse.status, 201);

    const classificationResponse = await handleScenarioProvisioningApi(
      jsonRequest("http://localhost/api/scenario-provisioning/mail-messages/classify", {
        mailboxKey: "primary",
        messageId: "dan-automation-reply-1",
        threadId: "self-thread",
      }),
      environment,
    );
    assert.deepEqual((await classificationResponse.json()).classification, {
      automationAuthored: true,
      recovered: false,
      reply,
    });

    const loopAttempt = await handleScenarioProvisioningApi(
      jsonRequest("http://localhost/api/scenario-provisioning/jobs", manifest({
        idempotencyKey: "gmail-primary-dan-automation-reply-1",
        source: { provider: "gmail", mailboxKey: "primary", messageId: "dan-automation-reply-1", threadId: "self-thread", sender: "dholmes97@gmail.com" },
      })),
      environment,
    );
    assert.equal(loopAttempt.status, 409);
    assert.equal((await loopAttempt.json()).code, "mail_message_automation_authored");

    const humanClassification = await handleScenarioProvisioningApi(
      jsonRequest("http://localhost/api/scenario-provisioning/mail-messages/classify", {
        mailboxKey: "primary",
        messageId: "dan-human-followup-1",
        threadId: "self-thread",
      }),
      environment,
    );
    assert.equal((await humanClassification.json()).classification.automationAuthored, false);
  });
});

function jsonRequest(url, body, method = "POST") {
  const serialized = JSON.stringify(body);
  return new Request(url, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "content-length": String(Buffer.byteLength(serialized)),
    },
    body: serialized,
  });
}

function manifest(overrides = {}) {
  return baseManifest({
    idempotencyKey: "gmail-primary-dan-human-1",
    source: { provider: "gmail", mailboxKey: "primary", messageId: "dan-human-1", threadId: "self-thread", sender: "dholmes97@gmail.com" },
    ...overrides,
  });
}
