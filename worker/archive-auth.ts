import type { Env } from "./types.ts";
import { AUTH_SESSION_COOKIE, cookieValue } from "../shared/auth-domain.ts";
import { readBoundedJsonObject } from "./request-security.ts";

const ORIGIN = "https://dnd.fridaylunchcrew.com";
const CALLBACK = "https://d-and-d-campaign.vercel.app/api/ask/callback";
const HEADERS = { "cache-control": "private, no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };
const HEX = /^[a-f0-9]{64}$/;
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), hex).join("");
function hex(n: number) { return n.toString(16).padStart(2, "0"); }
async function digest(s: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), hex).join("");
}
function go(url: string) {
  return new Response(null, { status: 303, headers: { ...HEADERS, location: url } });
}
function reply(data: object = {}, status = 200) {
  return Response.json(data, { status, headers: HEADERS });
}

// Only a real Google-linked member of this campaign can obtain or use an archive
// grant. The map session stays on this origin. No profile, game data or roles cross.
const member = `SELECT s.identity_id AS member FROM auth_sessions s
  JOIN auth_accounts a ON a.identity_id = s.identity_id AND a.provider = 'google'
  JOIN campaign_memberships m ON m.identity_id = s.identity_id AND m.campaign_id = 'campaign-force-of-nature'
  JOIN campaigns c ON c.id = m.campaign_id AND c.deleted_at IS NULL
  WHERE s.revoked_at IS NULL AND s.expires_at > ? AND s.identity_id NOT LIKE 'identity-combat-qa-%'
    AND s.token_hash = `;

export async function archiveAuth(request: Request, env: Env, action: string): Promise<Response> {
  const url = new URL(request.url);
  if (url.origin !== ORIGIN) return reply({}, 404);
  const now = Date.now();
  if (action === "start") {
    if (request.method !== "GET") return reply({}, 405);
    const state = url.searchParams.get("state") || "";
    const challenge = url.searchParams.get("challenge") || "";
    if (!HEX.test(state) || !HEX.test(challenge)) return reply({}, 400);
    const raw = cookieValue(request.headers.get("cookie"), AUTH_SESSION_COOKIE);
    const session = await digest(raw);
    const allowed = raw && await env.DB.prepare(member + "?").bind(now, session).first();
    if (!allowed) {
      if (url.searchParams.get("attempt") === "1") return go(CALLBACK + "?state=" + state + "&error=denied");
      const back = "/api/auth/archive/start?state=" + state + "&challenge=" + challenge + "&attempt=1";
      return go(ORIGIN + "/api/auth/google/start?returnTo=" + encodeURIComponent(back));
    }
    // Reuse the bounded, expiring operation lease store. Neither a raw code,
    // verifier, map cookie nor archive cookie is stored. Only hashes persist.
    const code = token();
    const key = "archive:code:" + await digest(code + ":" + challenge);
    await env.DB.prepare("INSERT INTO operation_leases (key, lease_token, expires_at) VALUES (?, ?, ?)")
      .bind(key, session, now + 60000).run();
    return go(CALLBACK + "?state=" + state + "&code=" + code);
  }
  // Back-channel only. Never use a browser's map cookie for these operations.
  if (request.method !== "POST" || request.headers.has("origin") ||
      request.headers.get("content-type") !== "application/json") return reply({}, 400);
  const body = await readBoundedJsonObject(request, 1024);
  if (action === "exchange") {
    const { code, verifier } = body;
    if (typeof code !== "string" || !HEX.test(code) || typeof verifier !== "string" || !HEX.test(verifier)) return reply({}, 400);
    const key = "archive:code:" + await digest(code + ":" + await digest(verifier));
    const grant = token();
    // The atomic key change redeems the short code exactly once. Recheck parent
    // session and membership on every use, including immediately after sign-in.
    const claimed = await env.DB.prepare(
      "UPDATE operation_leases SET key = ?, expires_at = ? WHERE key = ? AND expires_at > ? RETURNING expires_at",
    ).bind("archive:grant:" + await digest(grant), now + 86400000, key, now).first();
    if (!claimed) return reply({}, 401);
    return reply({ grant });
  }
  const { grant } = body;
  if (typeof grant !== "string" || !HEX.test(grant)) return reply({}, 400);
  const key = "archive:grant:" + await digest(grant);
  if (action === "logout") {
    await env.DB.prepare("DELETE FROM operation_leases WHERE key = ?").bind(key).run();
    return reply({ signedOut: true });
  }
  if (action !== "check") return reply({}, 404);
  const current = await env.DB.prepare(member +
    "(SELECT lease_token FROM operation_leases WHERE key = ? AND expires_at > ?)").bind(now, key, now).first<{ member: string }>();
  return current ? reply({ player: await digest("force-archive:" + current.member) }) : reply({}, 401);
}
