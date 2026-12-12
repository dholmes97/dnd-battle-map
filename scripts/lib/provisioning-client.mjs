export function provisioningClient(timeoutMs, requestName) {
  const token = process.env.SCENARIO_PROVISIONING_TOKEN?.trim() ?? "";
  if (token.length < 32) fail("Set SCENARIO_PROVISIONING_TOKEN to the dedicated scenario-provisioning secret.");
  const siteUrl = cleanSiteUrl(process.env.BATTLE_MAP_SITE_URL);
  if (!siteUrl) fail("Set BATTLE_MAP_SITE_URL to the deployed battle-map origin, such as https://example.com.");

  return async function apiJson(path, init) {
    const response = await fetch(`${siteUrl}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/json",
        ...init?.headers,
      },
      signal: AbortSignal.timeout(timeoutMs),
    }).catch((error) => fail(`${requestName} failed: ${error.message}`));
    const text = await response.text();
    let body;
    try { body = text ? JSON.parse(text) : {}; } catch { fail(`Provisioning API returned non-JSON status ${response.status}.`); }
    if (!response.ok) fail(`Provisioning API ${body.code ?? response.status}: ${body.error ?? "request failed"}`);
    return body;
  };
}

function cleanSiteUrl(value) {
  try {
    const url = new URL(value ?? "");
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.pathname !== "/") return "";
    return url.origin;
  } catch {
    return "";
  }
}

export function fail(message) {
  console.error(message);
  process.exit(1);
}
