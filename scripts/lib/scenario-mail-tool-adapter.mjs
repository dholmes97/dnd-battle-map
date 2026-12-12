// Only this adapter knows the Codex connector/tool interfaces. It has no access
// to bearer-token bytes; the child CLI retrieves those directly from Keychain.
export function createScenarioMailToolAdapter(tools, catalog, repositoryRoot) {
  const allowed = new Set(["search_email_ids", "read_email", "list_labels", "apply_labels_to_emails", "send_email"]);
  const quote = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;
  return {
    async gmail(action, args) {
      if (!allowed.has(action)) throw new Error("unsupported_gmail_action");
      const entry = catalog.find((tool) => tool.name.endsWith(`gmail_${action}`));
      if (!entry) throw new Error("gmail_tool_unavailable");
      let result;
      try { result = await tools[entry.name](args); } catch { throw new Error("gmail_transport_failed"); }
      if (result?.isError || !result?.structuredContent || typeof result.structuredContent !== "object") throw new Error("gmail_request_failed");
      return result.structuredContent;
    },
    async mail(args) {
      let result;
      try {
        result = await tools.exec_command({
          cmd: `node scripts/scenario-mail-automation.mjs mail ${args.map(quote).join(" ")}`,
          workdir: repositoryRoot,
          sandbox_permissions: "require_escalated",
          justification: "Use the authorized scenario-mail client with its runtime-only Keychain credential.",
          max_output_tokens: 12000, yield_time_ms: 10000,
        });
        let output = result.output;
        for (let attempt = 0; result.session_id && attempt < 6; attempt++) {
          result = await tools.write_stdin({ session_id: result.session_id, chars: "", yield_time_ms: 10000, max_output_tokens: 12000 });
          output += result.output;
        }
        if (result.session_id || result.exit_code !== 0) throw new Error("scenario_mail_client_failed");
        return JSON.parse(output);
      } catch { throw new Error("scenario_mail_client_failed"); }
    },
  };
}
