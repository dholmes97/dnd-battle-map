export type RateLimitPolicy = { limit: number; windowMs: number };

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

// Each isolate spends only permits already charged to both durable D1
// counters. Losing an isolate can waste unused permits, never recreate them.
export function createRateLimitReservations() {
  const permits = new Map<string, { remaining: number; expires: number }>();
  return async function reserve(
    db: D1Database, globalKey: string, globalPolicy: RateLimitPolicy,
    clientKey: string, clientPolicy: RateLimitPolicy, now = Date.now(),
  ) {
    const key = JSON.stringify([globalKey, clientKey]);
    const local = permits.get(key);
    if (local && local.expires > now && local.remaining > 0) {
      local.remaining--;
      return { allowed: true, scope: null, retryAfterSeconds: 0 };
    }
    const count = Math.min(12, globalPolicy.limit, Math.max(1, Math.floor(clientPolicy.limit / 2)));
    const result = await consumeRateLimitPair(db, globalKey, globalPolicy, clientKey, clientPolicy, now, count);
    if (result.allowed && result.expires !== undefined) {
      if (permits.size >= 2048) permits.delete(permits.keys().next().value!);
      permits.set(key, { remaining: count - 1, expires: result.expires });
    }
    return result;
  };
}

export const consumeReservedRateLimit = createRateLimitReservations();

function prepareRateLimitUpsert(db: D1Database, key: string, policy: RateLimitPolicy, now: number, count: number) {
  const windowEndsAt = now + policy.windowMs;
  return db.prepare(
    `INSERT INTO request_rate_limits (key, request_count, window_ends_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       request_count = CASE
         WHEN request_rate_limits.window_ends_at <= ? THEN excluded.request_count
         ELSE request_rate_limits.request_count + excluded.request_count
       END,
       window_ends_at = CASE
         WHEN request_rate_limits.window_ends_at <= ? THEN excluded.window_ends_at
         ELSE request_rate_limits.window_ends_at
       END,
       updated_at = excluded.updated_at
     WHERE request_rate_limits.window_ends_at <= ?
        OR request_rate_limits.request_count + excluded.request_count <= ?
     RETURNING request_count, window_ends_at`,
  ).bind(key, count, windowEndsAt, now, now, now, now, policy.limit);
}

export async function consumeRateLimitPair(
  db: D1Database,
  globalKey: string,
  globalPolicy: RateLimitPolicy,
  clientKey: string,
  clientPolicy: RateLimitPolicy,
  now = Date.now(),
  count = 1,
): Promise<{ allowed: boolean; scope: "global" | "client" | null; retryAfterSeconds: number; expires?: number }> {
  const [globalResult, clientResult] = await db.batch<{ request_count: number; window_ends_at: number }>([
    prepareRateLimitUpsert(db, globalKey, globalPolicy, now, count),
    prepareRateLimitUpsert(db, clientKey, clientPolicy, now, count),
  ]);
  const globalRow = globalResult.results[0];
  const clientRow = clientResult.results[0];
  if (globalRow && clientRow) {
    if (globalKey.startsWith("global:") && globalRow.request_count === count) {
      await db.batch([
        db.prepare("DELETE FROM request_rate_limits WHERE key <> ? AND window_ends_at <= ?").bind(globalKey, now),
        db.prepare("DELETE FROM operation_leases WHERE expires_at <= ?").bind(now),
      ]);
    }
    return { allowed: true, scope: null, retryAfterSeconds: 0, expires: Math.min(globalRow.window_ends_at, clientRow.window_ends_at) };
  }
  const deniedKey = !globalRow ? globalKey : clientKey;
  const fallbackWindow = now + (!globalRow ? globalPolicy.windowMs : clientPolicy.windowMs);
  const existing = await db.prepare(
    "SELECT window_ends_at FROM request_rate_limits WHERE key = ?",
  ).bind(deniedKey).first<{ window_ends_at: number }>();
  return {
    allowed: false,
    scope: !globalRow ? "global" : "client",
    retryAfterSeconds: Math.max(1, Math.ceil(((existing?.window_ends_at ?? fallbackWindow) - now) / 1_000)),
  };
}

export async function consumeRateLimit(
  db: D1Database,
  key: string,
  policy: RateLimitPolicy,
  now = Date.now(),
): Promise<RateLimitResult> {
  const windowEndsAt = now + policy.windowMs;
  const row = await db.prepare(
    `INSERT INTO request_rate_limits (key, request_count, window_ends_at, updated_at)
     VALUES (?, 1, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       request_count = CASE
         WHEN request_rate_limits.window_ends_at <= ? THEN 1
         ELSE request_rate_limits.request_count + 1
       END,
       window_ends_at = CASE
         WHEN request_rate_limits.window_ends_at <= ? THEN excluded.window_ends_at
         ELSE request_rate_limits.window_ends_at
       END,
       updated_at = excluded.updated_at
     WHERE request_rate_limits.window_ends_at <= ?
        OR request_rate_limits.request_count < ?
     RETURNING request_count, window_ends_at`,
  ).bind(key, windowEndsAt, now, now, now, now, policy.limit).first<{
    request_count: number;
    window_ends_at: number;
  }>();
  if (row) {
    if (key.startsWith("global:") && row.request_count === 1) {
      await db.prepare(
        "DELETE FROM request_rate_limits WHERE key <> ? AND window_ends_at <= ?",
      ).bind(key, now).run();
      await db.prepare(
        "DELETE FROM operation_leases WHERE expires_at <= ?",
      ).bind(now).run();
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }
  const existing = await db.prepare(
    "SELECT window_ends_at FROM request_rate_limits WHERE key = ?",
  ).bind(key).first<{ window_ends_at: number }>();
  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil(((existing?.window_ends_at ?? windowEndsAt) - now) / 1_000)),
  };
}

export async function acquireOperationLease(
  db: D1Database,
  key: string,
  leaseMs: number,
  now = Date.now(),
): Promise<string | null> {
  const token = crypto.randomUUID();
  const row = await db.prepare(
    `INSERT INTO operation_leases (key, lease_token, expires_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       lease_token = excluded.lease_token,
       expires_at = excluded.expires_at
     WHERE operation_leases.expires_at <= ?
     RETURNING lease_token`,
  ).bind(key, token, now + leaseMs, now).first<{ lease_token: string }>();
  return row?.lease_token === token ? token : null;
}

export async function releaseOperationLease(
  db: D1Database,
  key: string,
  token: string,
): Promise<void> {
  await db.prepare(
    "DELETE FROM operation_leases WHERE key = ? AND lease_token = ?",
  ).bind(key, token).run();
}
