#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { createScenarioMailAutomationCore } from "./lib/scenario-mail-automation-core.mjs";
import { createScenarioMailToolAdapter } from "./lib/scenario-mail-tool-adapter.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const policy = JSON.parse(readFileSync(new URL("../automation/scenario-mail-policy.json", import.meta.url), "utf8"));
const [command, action, ...args] = process.argv.slice(2);

try {
  if (command === "bridge") {
    if (!["poll", "reply"].includes(action) || (action === "poll" && args.length) || (action === "reply" && args.length !== 1)) throw new Error("invalid_bridge_arguments");
    const input = action === "reply" ? JSON.parse(readFileSync(args[0], "utf8")) : null;
    // This is trusted local JavaScript, not email or remote executable content.
    // The caller evaluates it inside functions.exec, where connected tools live.
    console.log(`(async () => { const core = (${createScenarioMailAutomationCore.toString()})(); const adapter = (${createScenarioMailToolAdapter.toString()})(tools, ALL_TOOLS, ${JSON.stringify(root)}); return core.${action}(adapter, ${JSON.stringify(policy)}, ${JSON.stringify(input)}); })()`);
  } else if (command === "mail") {
    const arities = { classify: [3,4], context: [1,5], reserve: [2,2], record: [4,4], status: [1,1] };
    const bound = arities[action];
    if (!bound || args.length < bound[0] || args.length > bound[1] || args.some((value) => !/^[A-Za-z0-9@._:+-]{1,250}$/.test(value))) throw new Error("invalid_mail_arguments");
    runAuthenticated("scenario:mail-reply", [action, ...args]);
  } else if (command === "provision" && action && args.length === 0) {
    runAuthenticated("scenario:provision", [resolve(action)]);
  } else {
    throw new Error("usage: node scripts/scenario-mail-automation.mjs bridge poll | bridge reply <private-reply.json> | mail <context|classify|reserve|record|status> ... | provision <envelope.json>");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

function runAuthenticated(script, arguments_) {
  let token;
  try {
    token = execFileSync("/usr/bin/security", ["find-generic-password", "-s", policy.keychainService, "-a", policy.keychainAccount, "-w"], { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch { throw new Error("scenario_keychain_lookup_failed"); }
  if (token.length < 32) throw new Error("scenario_keychain_secret_invalid");
  const child = spawnSync("npm", ["run", "--silent", script, "--", ...arguments_], {
    cwd: root, encoding: "utf8", timeout: command === "provision" ? 600000 : 40000,
    maxBuffer: 1024 * 1024,
    env: { ...process.env, SCENARIO_PROVISIONING_TOKEN: token, BATTLE_MAP_SITE_URL: policy.siteOrigin },
  });
  // Never reflect credentials or raw error payloads, including on child failure.
  if (child.status !== 0 || child.error) throw new Error("scenario_client_failed");
  process.stdout.write(child.stdout.replaceAll(token, "[redacted]"));
}
