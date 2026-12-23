import { json, methodNotAllowed } from "./http.ts";
import { cleanCode, cleanId, cleanText } from "../shared/input.ts";
import { combatActionFromRow } from "./combat-action.ts";
import { TOKEN_COLUMNS } from "./adapters/d1-columns.ts";
import { secureRollDie } from "./dice.ts";
import { readTable, readProjection } from "./adapters/d1-encounter-projection.ts";
import { journalCommand } from "./commands/journal-commands.ts";
import { projectJournal } from "../shared/journal.ts";
import { encounterProfiles } from "../shared/field-guide.ts";
import {
  DEFAULT_DEVICE_SIZES,
  DEFAULT_IMAGE_SIZES,
  handleImageOptimization,
} from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";
import { createD1Beyond20Repository } from "./adapters/d1-beyond20-repository.ts";
import { linkBeyond20, syncBeyond20Hp } from "./commands/beyond20-commands.ts";
import {
  CHARACTER_ART_ASSETS,
  type CreatureSize,
  isCreatureSize,
} from "../shared/creature-library";
import { hydrateMapPackage, parseStoredMapSetup, readMapPackage } from "../shared/map-package";
import { identityControlsToken, resolveTokenController } from "../shared/token-control.ts";
import { historyStacks } from "../shared/action-history.ts";
import { healthBand } from "../shared/health.ts";
import { movementPolicyDenial } from "../shared/battle-map-policies.ts";
import { transitionTokenMove } from "../shared/encounter-transitions.ts";
import { normalizeAltitude } from "../shared/token-altitude.ts";
import { pointVisibleToViewer, visibilityForViewer } from "../shared/fog-of-war.ts";
import {
  mapPackageForViewer,
} from "../shared/encounter-domain.ts";
import {
  chatMessageVisibleToViewer,
} from "../shared/chat-domain.ts";
import {
  HANDOUT_DISPLAY_MAX_BYTES,
  HANDOUT_MAX_PER_SCENARIO,
  HANDOUT_THUMBNAIL_MAX_BYTES,
  cleanHandoutTitle,
  handoutVisibleToViewer,
  inspectStoredHandout,
  storedHandoutVariantError,
} from "../shared/handout-domain.ts";
import {
  SPELL_CONE_ART,
  SPELL_EFFECT_KIND,
  SPELL_EFFECTS,
  readSpellCone,
} from "../shared/spell-effects";
import {
  type CommandName,
  type CommandPayload,
  type EncounterState,
  type Role,
} from "../shared/contracts";
import { parseCommandRequest } from "../shared/command-parser.ts";
import {
  combatRollDisclosure,
  projectCombatAttackDetails,
  projectCombatDamageValues,
  projectDamageAdjudication,
  validateCombatActionValues,
  validActionDamageDice,
  type DamageAdjudication,
} from "../shared/combat-rolling.ts";
import { bearerSecretMatches } from "../shared/secret-auth.ts";
import { handleCreaturePngRetirement, retiredPngReplacement } from "./creature-png-retirement.ts";
import { annotationGeometryIsBounded } from "../shared/annotation-geometry.ts";
import { inspectCatalogPng, inspectCatalogWebp, type CatalogImageVariant } from "../shared/catalog-image.ts";
import { validateCatalogActionImport } from "../shared/catalog-action-import.ts";
import { validateCreatureReference, type CreatureReference } from "../shared/creature-stat-block.ts";
import { findStoredCreatureBlockSources, prepareCreatureReferenceUpsert } from "./adapters/d1-creature-reference-repository.ts";
import { indexRowsByKey } from "../shared/projection-index.ts";
import {
  cleanCorrelationId,
  correlationSampleSelected,
  OPERATION_ID_HEADER,
  REQUEST_ID_HEADER,
  requestOutcome,
} from "../shared/request-correlation.ts";
import {
  API_JSON_BODY_MAX_BYTES,
  CATALOG_DISPLAY_IMPORT_JSON_MAX_BYTES,
  CATALOG_DISPLAY_IMPORT_MAX_DECODED_BYTES,
  CATALOG_DISPLAY_MAX_BYTES,
  CATALOG_IMAGE_MAX_BYTES,
  CATALOG_IMAGE_MAX_ENCODED_CHARACTERS,
  CATALOG_IMPORT_JSON_MAX_BYTES,
  CATALOG_IMPORT_MAX_DECODED_BYTES,
  HANDOUT_MULTIPART_MAX_BYTES,
  MAX_ACTIONS_PER_ENCOUNTER,
  MAX_CATALOG_ASSET_VARIANTS,
  MAX_CATALOG_ENTRIES,
  MAX_CATALOG_FAMILIES,
  MAX_COMBAT_ACTIONS_PER_OWNER,
  MAX_LIVE_PREVIEWS_PER_ENCOUNTER,
  MAX_PARTICIPANTS_PER_ENCOUNTER,
  MAX_SCENARIOS,
  RATE_LIMIT_POLICIES,
} from "../shared/resource-limits.ts";
import {
  LIVE_PREVIEW_TTL_MS,
  previewSetFingerprint,
  validateLivePreviewInput,
  type RemoteTokenPreview,
} from "../shared/live-motion.ts";
import {
  buildEncounterStateDelta,
  DELTA_STATE_HEADER,
  KNOWN_VERSION_HEADER,
  parseSectionDigestsHeader,
  STATE_DIGESTS_HEADER,
  type StateSectionDigests,
} from "../shared/state-delta.ts";
import {
  deleteHandout,
  sendChatMessage,
  type ChatHandoutCommandContext,
} from "./commands/chat-handout-commands";
import type { CommandOutcome } from "./commands/types";
import type { CombatRollRow } from "./ports/combat-roll-repository.ts";
import { createD1ChatHandoutRepository, createR2HandoutObjectStorage } from "./adapters/d1-chat-handout-repository";
import {
  addAnnotation,
  clearAnnotations,
  removeAnnotation,
  setFogMode,
  setStrictMovement,
  setVisionDoorOpen,
  updateSharedFog,
  type AnnotationFogCommandContext,
} from "./commands/annotation-fog-commands";
import { createD1AnnotationFogRepository } from "./adapters/d1-annotation-fog-repository";
import {
  applyMapDraft,
  configureEncounter,
  createScenario,
  discardMapDraft,
  renameScenario,
  saveMapDraft,
  type ScenarioMapCommandContext,
} from "./commands/scenario-map-commands";
import { createD1ScenarioMapRepository } from "./adapters/d1-scenario-map-repository";
import { hydrateStoredMap, mapImageFromRow } from "./map-images.ts";
import {
  advanceTurn,
  correctTurn,
  setInitiative,
  setInitiativeGroup,
  startCombat,
  type InitiativeCombatCommandContext,
} from "./commands/initiative-combat-commands";
import { createD1InitiativeCombatRepository } from "./adapters/d1-initiative-combat-repository";
import {
  addEffect,
  applyHp,
  createSpellEffect,
  createToken,
  deleteToken,
  removeEffect,
  resizeSpellEffect,
  setTemporaryHp,
  updateToken,
  type TokenEffectCommandContext,
} from "./commands/token-effect-commands";
import { createD1TokenEffectRepository } from "./adapters/d1-token-effect-repository";
import {
  adjudicateDamage,
  deleteCombatAction,
  releaseAttackOutcome,
  rollAttack,
  rollDamage,
  saveCombatAction,
  type CombatRollCommandContext,
} from "./commands/combat-roll-commands.ts";
import { createD1CombatRollRepository } from "./adapters/d1-combat-roll-repository.ts";
import { redo, undo, type HistoryCommandContext } from "./commands/history-commands";
import { createD1HistoryRepository, participantActions } from "./adapters/d1-history-repository";
import { createD1MutationUnitOfWork } from "./adapters/d1-mutation-unit-of-work.ts";
import { MutationConflictError } from "./ports/mutation-unit-of-work.ts";
import {
  abandonStorageWriteIntent,
  createStorageWriteIntent,
  queueStorageCleanupStatement,
  reconcileStorageLifecycle,
} from "./adapters/d1-storage-lifecycle.ts";
import { createD1ScenarioProvisioningRepository } from "./adapters/d1-scenario-provisioning-repository.ts";
import {
  acquireOperationLease,
  consumeReservedRateLimit,
  consumeRateLimitPair,
  releaseOperationLease,
  type RateLimitPolicy,
} from "./adapters/d1-request-guard.ts";
import {
  RequestBodyError,
  readBoundedFormData,
  readBoundedJsonObject,
} from "./request-security.ts";
import { handleScenarioProvisioningApi } from "./scenario-provisioning-api.ts";
import { archiveAuth } from "./archive-auth.ts";
import { authenticatedIdentity, handleAuthRequest } from "./auth.ts";
import { purgeExpiredCampaign } from "./adapters/d1-campaign-trash.ts";
import { handleCampaignCollection, handleCampaignResource } from "./campaigns.ts";
import { handleQaSession, QA_SESSION_TTL_MS, resetQaFixture } from "./qa-sessions.ts";
import type {
  CreatureCatalogRow,
  EncounterRow,
  Env,
  HandoutRow,
  ParticipantRow,
  TokenRow,
  WorkerExecutionContext,
} from "./types";

const API_ROUTE =
  /^\/api\/encounters\/([^/]+)\/(join|state|events|heartbeat|move|command|preview)$/;
const PARTICIPANT_TOUCH_INTERVAL_MS = 15_000;
const COMMANDS_REQUIRING_ACTIVE_MAP = new Set<CommandName>([
  "create-scenario", "save-map-draft", "apply-map-draft",
  "set-fog-mode", "set-vision-door-open", "update-shared-fog",
]);
const HANDOUT_API_ROUTE =
  /^\/api\/encounters\/([^/]+)\/handouts(?:\/([^/]+)(?:\/(thumbnail|display))?)?$/;
const PRODUCTION_BACKUP_ROUTE = /^\/api\/admin\/production-backup\/(d1|r2(?:\/object)?)$/;
const AUTH_ROUTE = /^\/api\/auth\/(session|dev-login|logout|google\/start|google\/callback|archive\/(?:start|exchange|check|logout))$/;
const CAMPAIGN_RESOURCE_ROUTE = /^\/api\/campaigns\/([a-zA-Z0-9-]{1,64})(?:\/(members|encounters|actions|hero|email-delegation|restore))?$/;

const PRODUCTION_BACKUP_PAGE_SIZE = 100;

let schemaReady: Promise<void> | null = null;

async function handleMapAsset(request: Request, env: Env, key: string): Promise<Response> {
  await ensureSchema(env);
  const provisioned = key.match(/^provisioned\/([a-zA-Z0-9-]{1,64})\/([a-zA-Z0-9._-]{1,96})\.jpg$/);
  if (provisioned) {
    const asset = await createD1ScenarioProvisioningRepository(env.DB)
      .findCommittedMapAsset(provisioned[1], provisioned[2]);
    if (!asset || !env.MAP_ASSETS) return new Response("Not found", { status: 404 });
    const stored = await env.MAP_ASSETS.get(asset.r2Key);
    if (!stored) return new Response("Map asset unavailable", { status: 503 });
    return new Response(stored.body, {
      headers: {
        "cache-control": "public, max-age=31536000, immutable",
        "content-type": asset.contentType,
        "etag": stored.httpEtag,
        "x-map-asset-source": "provisioned-r2",
        "x-content-type-options": "nosniff",
      },
    });
  }
  if (!/^[a-z0-9/_-]+\.(?:jpg|png)$/i.test(key)) return new Response("Not found", { status: 404 });
  const registered = await env.DB.prepare(
    "SELECT 1 AS found FROM map_images WHERE asset_path = ? LIMIT 1",
  ).bind(`/map-assets/${key}`).first();
  if (!registered) return new Response("Not found", { status: 404 });
  const headers = new Headers({
    "cache-control": "public, max-age=31536000, immutable",
    "content-type": key.endsWith(".jpg") ? "image/jpeg" : "image/png",
  });
  if (env.MAP_ASSETS) {
    const stored = await env.MAP_ASSETS.get(key);
    if (stored) {
      headers.set("etag", stored.httpEtag);
      headers.set("x-map-asset-source", "r2");
      return new Response(stored.body, { headers });
    }
  }
  const seedUrl = new URL(`/assets/full-map-seeds/${key}`, request.url);
  if (!env.ASSETS) {
    return Response.redirect(seedUrl, 307);
  }
  const seedRequest = new Request(seedUrl);
  const seed = await env.ASSETS.fetch(seedRequest);
  if (!seed.ok || !seed.body) return new Response("Map asset unavailable", { status: 503 });
  const bytes = await seed.arrayBuffer();
  if (env.MAP_ASSETS) {
    await env.MAP_ASSETS.put(key, bytes, { httpMetadata: { contentType: headers.get("content-type") ?? undefined, cacheControl: headers.get("cache-control") ?? undefined } });
    headers.set("x-map-asset-source", "seeded-r2");
  } else headers.set("x-map-asset-source", "packaged-fallback");
  return new Response(bytes, { headers });
}

function cleanCreatureAssetKey(value: string): string {
  try {
    const key = decodeURIComponent(value);
    return /^tokens\/[a-z0-9/_-]+\.(?:png|webp|jpe?g)$/i.test(key) ? key : "";
  } catch {
    return "";
  }
}

function creatureContentType(key: string): string {
  if (/\.webp$/i.test(key)) return "image/webp";
  if (/\.jpe?g$/i.test(key)) return "image/jpeg";
  return "image/png";
}

const CATALOG_DISPLAY_ASSET_PREFIX = "/creature-assets/display/v1/";

function catalogDisplayAssetUrl(value: string | null): string | null {
  if (!value) return value;
  if (value.startsWith(CATALOG_DISPLAY_ASSET_PREFIX)) return value;
  const match = value.match(/^\/creature-assets\/(tokens\/(?!provisioned\/)[a-z0-9/_-]+)\.png$/i);
  return match ? `${CATALOG_DISPLAY_ASSET_PREFIX}${match[1]}.webp` : value;
}

function canonicalCatalogTokenAsset(value: string): string {
  const match = value.match(/^\/creature-assets\/display\/v1\/(tokens\/[a-z0-9/_-]+)\.webp$/i);
  return match ? `/creature-assets/${match[1]}.png` : value;
}

async function creatureAssetBytes(env: Env, request: Request, key: string): Promise<ArrayBuffer | null> {
  const storageKey = `creature-catalog/original/${key}`;
  if (env.MAP_ASSETS) {
    const stored = await env.MAP_ASSETS.get(storageKey);
    if (stored) return stored.arrayBuffer();
  }
  if (!env.ASSETS) return null;
  const seeded = await env.ASSETS.fetch(new Request(new URL(`/assets/${key}`, request.url)));
  if (!seeded.ok) return null;
  const bytes = await seeded.arrayBuffer();
  if (env.MAP_ASSETS) {
    await env.MAP_ASSETS.put(storageKey, bytes, {
      httpMetadata: {
        contentType: creatureContentType(key),
        cacheControl: "public, max-age=31536000, immutable",
      },
    });
  }
  return bytes;
}

async function handleCreatureAsset(request: Request, env: Env, rawKey: string): Promise<Response> {
  const key = cleanCreatureAssetKey(rawKey);
  if (!key) return new Response("Not found", { status: 404 });
  const thumbnail = new URL(request.url).searchParams.get("variant") === "thumbnail";
  const replacement = retiredPngReplacement(key);
  if (replacement && !thumbnail) {
    return Response.redirect(new URL(replacement, request.url), 307);
  }
  const provisioned = key.match(/^tokens\/provisioned\/([a-zA-Z0-9-]{1,64})\/([a-zA-Z0-9._-]{1,96})\.png$/);
  if (provisioned) {
    const committed = await env.DB.prepare(
      `SELECT a.r2_key
       FROM scenario_provisioning_assets a
       JOIN scenario_provisioning_jobs j ON j.id = a.job_id
       WHERE a.job_id = ? AND a.asset_id = ? AND a.kind = ?
         AND a.committed_at IS NOT NULL AND j.status = 'ready' LIMIT 1`,
    ).bind(provisioned[1], provisioned[2], thumbnail ? "creature-thumbnail" : "creature-original")
      .first<{ r2_key: string }>();
    if (!committed) return new Response("Not found", { status: 404 });
    if (!env.MAP_ASSETS) return new Response("Creature asset unavailable", { status: 503 });
    const stored = await env.MAP_ASSETS.get(committed.r2_key);
    if (!stored) return new Response("Creature asset unavailable", { status: 503 });
    return new Response(stored.body, {
      headers: {
        "cache-control": "public, max-age=31536000, immutable",
        "content-type": "image/png",
        "etag": stored.httpEtag,
        "x-creature-asset-source": thumbnail ? "provisioned-r2-thumbnail" : "provisioned-r2-original",
        "x-content-type-options": "nosniff",
      },
    });
  }
  const cacheHeaders = { "cache-control": "public, max-age=31536000, immutable" };
  const thumbnailKey = `creature-catalog/thumbnails/${key}`;
  if (thumbnail && env.MAP_ASSETS) {
    const stored = await env.MAP_ASSETS.get(thumbnailKey);
    if (stored) {
      return new Response(stored.body, { headers: { ...cacheHeaders, "content-type": creatureContentType(key), "x-creature-asset-source": "r2-thumbnail" } });
    }
  }
  if (thumbnail && env.ASSETS) {
    const seeded = await env.ASSETS.fetch(new Request(new URL(`/assets/creature-thumbnails/${key}`, request.url)));
    if (seeded.ok) {
      const thumbnailBytes = await seeded.arrayBuffer();
      if (env.MAP_ASSETS) {
        await env.MAP_ASSETS.put(thumbnailKey, thumbnailBytes, {
          httpMetadata: { contentType: creatureContentType(key), cacheControl: cacheHeaders["cache-control"] },
        });
      }
      return new Response(thumbnailBytes, { headers: { ...cacheHeaders, "content-type": creatureContentType(key), "x-creature-asset-source": env.MAP_ASSETS ? "seeded-r2-thumbnail" : "packaged-thumbnail" } });
    }
  }
  if (replacement) return new Response("Creature thumbnail unavailable", { status: 503, headers: { "cache-control": "no-store" } });
  const bytes = await creatureAssetBytes(env, request, key);
  if (!bytes) {
    const fallbackPath = thumbnail ? `/assets/creature-thumbnails/${key}` : `/assets/${key}`;
    return Response.redirect(new URL(fallbackPath, request.url), 307);
  }
  if (thumbnail && env.IMAGES) {
    const input = new Response(bytes).body;
    if (input) {
      const transformed = await env.IMAGES.input(input)
        .transform({ width: 144, height: 144, fit: "contain" })
        .output({ format: "image/png", quality: 80 });
      const thumbnailBytes = await transformed.response().arrayBuffer();
      if (env.MAP_ASSETS) {
        await env.MAP_ASSETS.put(thumbnailKey, thumbnailBytes, {
          httpMetadata: { contentType: "image/png", cacheControl: cacheHeaders["cache-control"] },
        });
      }
      return new Response(thumbnailBytes, { headers: { ...cacheHeaders, "content-type": "image/png", "x-creature-asset-source": "generated-thumbnail" } });
    }
  }
  return new Response(bytes, { headers: { ...cacheHeaders, "content-type": creatureContentType(key), "x-creature-asset-source": thumbnail ? "original-thumbnail-fallback" : "r2-original" } });
}

async function handleCreatureDisplayAsset(env: Env, rawKey: string): Promise<Response> {
  const key = cleanCreatureAssetKey(rawKey);
  if (!key || !/\.webp$/i.test(key)) return new Response("Not found", { status: 404 });
  if (env.MAP_ASSETS) {
    const stored = await env.MAP_ASSETS.get(`creature-catalog/display/${key}`);
    if (stored) {
      return new Response(stored.body, {
        headers: {
          "cache-control": "public, max-age=31536000, immutable",
          "content-type": "image/webp",
          "etag": stored.httpEtag,
          "x-content-type-options": "nosniff",
          "x-creature-asset-source": "r2-display-webp-v1",
        },
      });
    }
  }
  console.error("Catalog display WebP is missing", { key });
  return new Response("Creature display asset unavailable", {
    status: 503,
    headers: {
      "cache-control": "no-store",
      "content-type": "text/plain; charset=utf-8",
      "x-content-type-options": "nosniff",
      "x-creature-asset-source": "missing-display-webp-v1",
    },
  });
}

type ProjectionTelemetry = {
  durationMs: number;
  collectionReads: number;
  rows: {
    tokens: number;
    effects: number;
    annotations: number;
    chatMessages: number;
    handouts: number;
    mapImages: number;
  };
};

type ApiRequestTelemetry = {
  requestId: string;
  operationId: string | null;
  route: string;
  method: string;
  startedAt: number;
  projection: ProjectionTelemetry | null;
};

function createApiRequestTelemetry(request: Request, route: string): ApiRequestTelemetry {
  return {
    requestId: crypto.randomUUID(),
    operationId: cleanCorrelationId(request.headers.get(OPERATION_ID_HEADER)),
    route,
    method: request.method,
    startedAt: performance.now(),
    projection: null,
  };
}

function finishApiRequest(response: Response, telemetry: ApiRequestTelemetry): Response {
  const durationMs = Math.max(0, performance.now() - telemetry.startedAt);
  const headers = new Headers(response.headers);
  headers.set(REQUEST_ID_HEADER, telemetry.requestId);
  if (telemetry.operationId) headers.set(OPERATION_ID_HEADER, telemetry.operationId);
  const timings = [`request;dur=${durationMs.toFixed(1)}`];
  if (telemetry.projection) timings.push(`projection;dur=${telemetry.projection.durationMs.toFixed(1)}`);
  headers.set("server-timing", timings.join(", "));

  const unchangedPoll = telemetry.route === "events" && response.status === 204;
  const sampleDenominator = unchangedPoll ? 32 : 1;
  if (!unchangedPoll || correlationSampleSelected(telemetry.requestId, sampleDenominator)) {
    console.info(JSON.stringify({
      event: "api_request_completed",
      requestId: telemetry.requestId,
      operationId: telemetry.operationId,
      route: telemetry.route,
      method: telemetry.method,
      status: response.status,
      outcome: requestOutcome(response.status),
      durationMs: Math.round(durationMs * 10) / 10,
      sampleDenominator,
      projection: telemetry.projection,
    }));
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function knownRequestFailure(error: unknown): Response | null {
  if (error instanceof RequestBodyError) {
    return json({ error: error.message, code: error.code }, { status: error.status });
  }
  const limit = String(error).match(/resource_limit:([a-z_]+)/)?.[1];
  if (limit) {
    return json(
      { error: `This scenario has reached its ${limit.replaceAll("_", " ")} limit.`, code: "resource_limit" },
      { status: 409 },
    );
  }
  return null;
}

function apiFailure(
  error: unknown,
  label: string,
  fallback: string,
  telemetry?: ApiRequestTelemetry,
): Response {
  const known = knownRequestFailure(error);
  if (known) return known;
  console.error(JSON.stringify({
    event: "api_request_failed",
    requestId: telemetry?.requestId ?? null,
    operationId: telemetry?.operationId ?? null,
    route: telemetry?.route ?? null,
    label,
    errorType: error instanceof Error ? error.name : typeof error,
  }));
  return json({ error: fallback }, { status: 500 });
}

async function requestClientKey(request: Request): Promise<string> {
  const address = request.headers.get("cf-connecting-ip")?.slice(0, 64) || "local-client";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(address));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function enforceRateLimit(
  request: Request,
  env: Env,
  scope: string,
  policy: RateLimitPolicy,
  subject?: string,
  reserve = false,
): Promise<Response | null> {
  const client = subject || await requestClientKey(request);
  const consume = reserve ? consumeReservedRateLimit : consumeRateLimitPair;
  const result = await consume(
    env.DB,
    `global:${scope}`,
    { limit: policy.limit * 10, windowMs: policy.windowMs },
    `${scope}:${client}`,
    policy,
  );
  if (result.allowed) return null;
  return json(
    {
      error: result.scope === "global"
        ? "The service is receiving too many requests. Try again shortly."
        : "Too many requests. Try again shortly.",
      code: "rate_limited",
    },
    { status: 429, headers: { "retry-after": String(result.retryAfterSeconds) } },
  );
}

function commandOutcomeResponse(outcome: CommandOutcome): Response {
  return json(outcome.payload, { status: outcome.status ?? 200 });
}

function authorizedProductionBackup(request: Request, env: Env): boolean {
  return bearerSecretMatches(request.headers.get("authorization"), env.PRODUCTION_BACKUP_TOKEN);
}

function cleanBackupCursor(value: string | null): string | null {
  if (!value) return null;
  try {
    const decoded = new TextDecoder().decode(Uint8Array.from(atob(value), (character) => character.charCodeAt(0)));
    return decoded && decoded.length <= 1_024 ? decoded : null;
  } catch {
    return null;
  }
}

function cleanBackupOffset(value: string | null): number | null {
  if (value === null) return 0;
  if (!/^(0|[1-9]\d*)$/.test(value)) return null;
  const offset = Number(value);
  return Number.isSafeInteger(offset) && offset >= 0 && offset <= 10_000_000 ? offset : null;
}

function encodeBackupCursor(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function quoteBackupTable(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

async function productionBackupTables(env: Env): Promise<Array<{ name: string; sql: string }>> {
  const rows = await env.DB.prepare(
    "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND sql IS NOT NULL ORDER BY name",
  ).all<{ name: string; sql: string }>();
  return rows.results ?? [];
}

async function handleProductionD1Backup(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET") return methodNotAllowed("GET");
  if (!authorizedProductionBackup(request, env)) return json({ error: "Backup authorization failed." }, { status: 401 });
  const url = new URL(request.url);
  const requestedTable = url.searchParams.get("table");
  const backupTables = await productionBackupTables(env);
  if (!requestedTable) {
    const tables = [];
    for (const table of backupTables) {
      const count = await env.DB.prepare(`SELECT COUNT(*) AS count FROM ${quoteBackupTable(table.name)}`).first<{ count: number }>();
      tables.push({ name: table.name, rowCount: count?.count ?? 0 });
    }
    const includedTables = new Set(tables.map((table) => table.name));
    const schema = await env.DB.prepare(
      "SELECT type, name, tbl_name AS tableName, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END, name",
    ).all<{ type: string; name: string; tableName: string; sql: string }>();
    return json({
      formatVersion: 1,
      capturedAt: new Date().toISOString(),
      tables,
      schema: (schema.results ?? []).filter((entry) => includedTables.has(entry.tableName)),
    });
  }
  if (!backupTables.some((table) => table.name === requestedTable)) {
    return json({ error: "Unknown backup table." }, { status: 400 });
  }
  const offset = cleanBackupOffset(url.searchParams.get("offset"));
  if (offset === null) return json({ error: "Invalid backup offset." }, { status: 400 });
  const rows = await env.DB.prepare(`SELECT * FROM ${quoteBackupTable(requestedTable)} ORDER BY rowid LIMIT ? OFFSET ?`)
    .bind(PRODUCTION_BACKUP_PAGE_SIZE, offset).all<Record<string, unknown>>();
  const items = rows.results ?? [];
  return json({
    formatVersion: 1,
    table: requestedTable,
    offset,
    items,
    nextOffset: items.length === PRODUCTION_BACKUP_PAGE_SIZE ? offset + items.length : null,
  });
}

async function handleProductionR2Backup(request: Request, env: Env, object = false): Promise<Response> {
  if (request.method !== "GET") return methodNotAllowed("GET");
  if (!authorizedProductionBackup(request, env)) return json({ error: "Backup authorization failed." }, { status: 401 });
  if (!env.MAP_ASSETS) return json({ error: "Backup object storage is unavailable." }, { status: 503 });
  const url = new URL(request.url);
  if (object) {
    const key = cleanBackupCursor(url.searchParams.get("key"));
    if (!key) return json({ error: "A valid object key is required." }, { status: 400 });
    const stored = await env.MAP_ASSETS.get(key);
    if (!stored) return json({ error: "Backup object not found." }, { status: 404 });
    const headers = new Headers({
      "cache-control": "private, no-store",
      "content-type": stored.httpMetadata?.contentType ?? "application/octet-stream",
      "x-content-type-options": "nosniff",
      "x-r2-key": encodeBackupCursor(key),
    });
    if (stored.httpEtag) headers.set("etag", stored.httpEtag);
    return new Response(stored.body, { headers });
  }
  const cursor = cleanBackupCursor(url.searchParams.get("cursor"));
  const listed = await env.MAP_ASSETS.list({
    limit: PRODUCTION_BACKUP_PAGE_SIZE,
    ...(cursor ? { cursor } : {}),
  });
  return json({
    formatVersion: 1,
    objects: listed.objects.map((entry) => ({
      key: entry.key,
      encodedKey: encodeBackupCursor(entry.key),
      size: entry.size,
      etag: entry.httpEtag,
      uploaded: entry.uploaded.toISOString(),
      contentType: entry.httpMetadata?.contentType ?? null,
    })),
    truncated: listed.truncated,
    cursor: listed.truncated ? encodeBackupCursor(listed.cursor) : null,
  });
}

function codeFromPath(value: string): string {
  try {
    return cleanCode(decodeURIComponent(value));
  } catch {
    return "";
  }
}

const REQUIRED_SCHEMA_MIGRATION = "0056_live_motion_previews.sql";
const REQUIRED_SCHEMA_MARKER = "live-motion-previews-v1";

async function ensureSchema(env: Env): Promise<void> {
  if (!schemaReady) {
    schemaReady = env.DB.prepare(
      "SELECT 1 AS ready FROM app_maintenance WHERE id = ? LIMIT 1",
    )
      .bind(REQUIRED_SCHEMA_MARKER)
      .first<{ ready: number }>()
      .then((row) => {
        if (!row) {
          throw new Error(
            `Database migration ${REQUIRED_SCHEMA_MIGRATION} has not been applied.`,
          );
        }
      })
      .catch((error) => {
        schemaReady = null;
        throw error;
      });
  }
  await schemaReady;
}
async function handleCreatureCatalog(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET") {
    return methodNotAllowed("GET");
  }
  await ensureSchema(env);
  const rateLimited = await enforceRateLimit(request, env, "creature-catalog", RATE_LIMIT_POLICIES.publicRead);
  if (rateLimited) return rateLimited;
  const url = new URL(request.url);
  const limit = Math.min(48, Math.max(8, Math.trunc(Number(url.searchParams.get("limit"))) || 24));
  const offset = Math.max(0, Math.trunc(Number(url.searchParams.get("cursor"))) || 0);
  const family = cleanText(url.searchParams.get("family"), 32).toLowerCase();
  const query = cleanText(url.searchParams.get("q"), 48).toLowerCase();
  const filters = ["is_active = 1"];
  const edition = url.searchParams.get("edition");
  if (edition === "5.2.1") filters.push("id LIKE 'alder-24-%'");
  if (edition === "5.1") filters.push("id LIKE 'alder-14-%'");
  const familyScope = filters.join(" AND ");
  const bindings: Array<string | number> = [];
  if (family) {
    filters.push("family = ?");
    bindings.push(family);
  }
  if (query) {
    filters.push("lower(name) LIKE ?");
    bindings.push(`%${query.replace(/[%_]/g, "")}%`);
  }
  const rows = await env.DB.prepare(
    `SELECT id, name, family, creature_type, size, default_hp, hit_dice,
            armor_class, challenge_rating, default_speed, walk_speed, fly_speed,
            swim_speed, climb_speed, burrow_speed, token_asset, thumbnail_asset, sort_order
     FROM creature_catalog
     WHERE ${filters.join(" AND ")}
     ORDER BY sort_order, id
     LIMIT ? OFFSET ?`,
  )
    .bind(...bindings, limit + 1, offset)
    .all<CreatureCatalogRow>();
  const families = await env.DB.prepare(
    `SELECT DISTINCT family FROM creature_catalog WHERE ${familyScope} ORDER BY family LIMIT ?`,
  ).bind(MAX_CATALOG_FAMILIES).all<{ family: string }>();
  const page = rows.results.slice(0, limit);
  return json({
    items: page.map((creature) => ({
      id: creature.id,
      name: creature.name,
      family: creature.family,
      creatureType: creature.creature_type,
      size: creature.size,
      defaultHp: creature.default_hp,
      hitDice: creature.hit_dice,
      armorClass: creature.armor_class,
      challengeRating: creature.challenge_rating,
      defaultSpeed: creature.default_speed,
      speeds: {
        walk: creature.walk_speed,
        fly: creature.fly_speed,
        swim: creature.swim_speed,
        climb: creature.climb_speed,
        burrow: creature.burrow_speed,
      },
      artAsset: catalogDisplayAssetUrl(creature.token_asset),
      thumbnailAsset: creature.thumbnail_asset,
    })),
    families: families.results.map((entry) => entry.family),
    nextCursor: rows.results.length > limit ? String(offset + limit) : null,
  });
}

function authorizedCatalogImport(request: Request, env: Env): boolean {
  return bearerSecretMatches(request.headers.get("authorization"), env.CATALOG_IMPORT_TOKEN);
}

function decodeCatalogImage(value: unknown, variant: CatalogImageVariant): Uint8Array | null {
  if (typeof value !== "string" || value.length === 0 || value.length > CATALOG_IMAGE_MAX_ENCODED_CHARACTERS) return null;
  try {
    const raw = value.replace(/^data:image\/(?:png|webp|jpeg);base64,/i, "");
    const decoded = atob(raw);
    if (decoded.length === 0 || decoded.length > CATALOG_IMAGE_MAX_BYTES) return null;
    const bytes = new Uint8Array(decoded.length);
    for (let index = 0; index < decoded.length; index += 1) bytes[index] = decoded.charCodeAt(index);
    return inspectCatalogPng(bytes, variant) ? bytes : null;
  } catch {
    return null;
  }
}

function cleanCatalogSpeed(value: unknown, required = false): number | null {
  if (value === null || value === undefined || value === "") return required ? 0 : null;
  const speed = Math.trunc(Number(value));
  return Number.isFinite(speed) && speed >= 0 && speed <= 240 ? speed : null;
}

async function handleCreatureCatalogImport(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") {
    return methodNotAllowed("POST");
  }
  if (!authorizedCatalogImport(request, env)) {
    return json({ error: "Catalog import authorization failed." }, { status: 401 });
  }
  if (!env.MAP_ASSETS) {
    return json({ error: "Creature asset storage is unavailable." }, { status: 503 });
  }
  await ensureSchema(env);
  const rateLimited = await enforceRateLimit(request, env, "catalog-import", RATE_LIMIT_POLICIES.catalogImport, "authorized-importer");
  if (rateLimited) return rateLimited;
  const leaseKey = "catalog-import";
  const lease = await acquireOperationLease(env.DB, leaseKey, 120_000);
  if (!lease) {
    return json({ error: "Another catalog import is already running.", code: "operation_in_progress" }, { status: 409 });
  }
  try {
    return await importCreatureCatalogBatch(request, env, env.MAP_ASSETS);
  } finally {
    await releaseOperationLease(env.DB, leaseKey, lease);
  }
}

async function importCreatureCatalogBatch(request: Request, env: Env, storage: R2Bucket): Promise<Response> {
  const body = await readBoundedJsonObject(request, CATALOG_IMPORT_JSON_MAX_BYTES);
  const entries = Array.isArray(body.creatures) ? body.creatures : [];
  if (entries.length === 0 || entries.length > 10) {
    return json({ error: "Import one to ten creatures per batch." }, { status: 400 });
  }
  const prepared: Array<{
    id: string; name: string; family: string; creatureType: string; size: CreatureSize;
    defaultHp: number; hitDice: string | null; armorClass: number; challengeRating: string | null;
    walk: number; fly: number | null; swim: number | null; climb: number | null; burrow: number | null;
    assetKey: string; tokenAsset: string; thumbnailAsset: string; original: Uint8Array; thumbnail: Uint8Array;
    actions: Array<{ id: string; values: NonNullable<ReturnType<typeof validateCombatActionValues>>; sourceRef: string }> | null;
    reference: CreatureReference | null;
  }> = [];
  const ids = new Set<string>();
  let decodedImageBytes = 0;
  for (const raw of entries) {
    if (!raw || typeof raw !== "object") return json({ error: "Every catalog entry must be an object." }, { status: 400 });
    const entry = raw as Record<string, unknown>;
    const id = cleanText(entry.id, 64).toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
    const name = cleanText(entry.name, 80);
    const family = cleanText(entry.family, 32).toLowerCase();
    const creatureType = cleanText(entry.creatureType, 32).toLowerCase() || family;
    const size = isCreatureSize(entry.size) ? entry.size : null;
    const defaultHp = Math.trunc(Number(entry.defaultHp));
    const armorClass = Math.trunc(Number(entry.armorClass));
    const challengeRating = cleanText(entry.challengeRating, 12) || null;
    const hitDice = cleanText(entry.hitDice, 24) || null;
    const reference = entry.reference === undefined ? null : validateCreatureReference(entry.reference);
    if (entry.reference !== undefined && (!reference ||
      (reference.statBlock?.sizeOptions && (!size || !reference.statBlock.sizeOptions.includes(size))))) {
      return json({ error: `Invalid creature reference for ${name || id || "an entry"}.` }, { status: 400 });
    }
    const speeds = entry.speeds && typeof entry.speeds === "object" ? entry.speeds as Record<string, unknown> : {};
    const walk = cleanCatalogSpeed(speeds.walk ?? entry.defaultSpeed, true);
    const fly = cleanCatalogSpeed(speeds.fly);
    const swim = cleanCatalogSpeed(speeds.swim);
    const climb = cleanCatalogSpeed(speeds.climb);
    const burrow = cleanCatalogSpeed(speeds.burrow);
    const original = decodeCatalogImage(entry.imageBase64, "original");
    const thumbnail = decodeCatalogImage(entry.thumbnailBase64, "thumbnail");
    const rawActions = entry.actions;
    let actions: Array<{ id: string; values: NonNullable<ReturnType<typeof validateCombatActionValues>>; sourceRef: string }> | null = null;
    if (rawActions !== undefined) {
      if (!Array.isArray(rawActions) || rawActions.length > MAX_COMBAT_ACTIONS_PER_OWNER) {
        return json({ error: `Invalid combat actions for ${name || id || "an entry"}.` }, { status: 400 });
      }
      actions = [];
      const actionIds = new Set<string>();
      for (const [index, rawAction] of rawActions.entries()) {
        if (!rawAction || typeof rawAction !== "object") {
          return json({ error: `Invalid combat action for ${name || id || "an entry"}.` }, { status: 400 });
        }
        const actionEntry = rawAction as Record<string, unknown>;
        const values = validateCombatActionValues(actionEntry.values ?? actionEntry, { requireManualRiderText: true });
        const sourceRef = cleanText(actionEntry.sourceRef, 160);
        if (!values || !sourceRef) {
          return json({ error: `Combat actions for ${name || id || "an entry"} require complete values and source provenance.` }, { status: 400 });
        }
        const actionSlug = values.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || `action-${index + 1}`;
        const actionId = `catalog-${id}-${actionSlug}-${index + 1}`.slice(0, 96);
        if (actionIds.has(actionId)) return json({ error: `Duplicate combat action for ${name}.` }, { status: 400 });
        actionIds.add(actionId);
        actions.push({ id: actionId, values, sourceRef });
      }
    }
    if (!id || !name || !family || !size || !Number.isFinite(defaultHp) || defaultHp < 1 || defaultHp > 10000 ||
        !Number.isFinite(armorClass) || armorClass < 1 || armorClass > 40 || walk === null || !original || !thumbnail) {
      return json({ error: `Invalid catalog metadata or images for ${name || id || "an entry"}.` }, { status: 400 });
    }
    if (ids.has(id)) return json({ error: `Duplicate catalog ID ${id}.` }, { status: 400 });
    ids.add(id);
    decodedImageBytes += original.byteLength + thumbnail.byteLength;
    if (decodedImageBytes > CATALOG_IMPORT_MAX_DECODED_BYTES) {
      return json({ error: "The decoded catalog image batch is too large." }, { status: 413 });
    }
    const assetKey = `tokens/catalog/${id}.png`;
    const tokenAsset = `/creature-assets/${assetKey}`;
    prepared.push({ id, name, family, creatureType, size, defaultHp, hitDice, armorClass, challengeRating,
      walk, fly, swim, climb, burrow, assetKey, tokenAsset,
      thumbnailAsset: `${tokenAsset}?variant=thumbnail&v=3`, original, thumbnail, actions, reference });
  }
  const references = prepared.flatMap(({ id, reference }) => reference ? [{ id, source: reference.source }] : []);
  if (references.length > 0) {
    const stored = await findStoredCreatureBlockSources(env.DB, references.map(({ id }) => id));
    for (const { id, source } of references) {
      const previous = stored.get(id);
      if (previous && (previous.rules_family !== source.rulesFamily ||
        previous.source_release !== source.release || previous.source_title !== source.title)) {
        return json({ error: `Use a distinct catalog ID for another source release of ${id}.` }, { status: 409 });
      }
    }
  }
  const catalogCount = await env.DB.prepare("SELECT COUNT(*) AS value FROM creature_catalog")
    .first<{ value: number }>();
  const existingCount = await env.DB.prepare(
    `SELECT COUNT(*) AS value FROM creature_catalog
     WHERE id IN (${prepared.map(() => "?").join(", ")})`,
  ).bind(...prepared.map((creature) => creature.id)).first<{ value: number }>();
  const newEntries = prepared.length - (existingCount?.value ?? 0);
  if ((catalogCount?.value ?? 0) + newEntries > MAX_CATALOG_ENTRIES) {
    return json({ error: "The creature catalog has reached its entry limit." }, { status: 409 });
  }
  const now = Date.now();
  const currentMax = await env.DB.prepare("SELECT COALESCE(MAX(sort_order), 0) AS value FROM creature_catalog")
    .first<{ value: number }>();
  let sortOrder = currentMax?.value ?? 0;
  for (const creature of prepared) {
    await Promise.all([
      storage.put(`creature-catalog/original/${creature.assetKey}`, creature.original, {
        httpMetadata: { contentType: "image/png", cacheControl: "public, max-age=31536000, immutable" },
      }),
      storage.put(`creature-catalog/thumbnails/${creature.assetKey}`, creature.thumbnail, {
        httpMetadata: { contentType: "image/png", cacheControl: "public, max-age=31536000, immutable" },
      }),
    ]);
    sortOrder += 10;
    const catalogWrite = env.DB.prepare(
      `INSERT INTO creature_catalog
       (id, name, family, creature_type, size, default_hp, hit_dice, armor_class, challenge_rating,
        default_speed, walk_speed, fly_speed, swim_speed, climb_speed, burrow_speed, source_asset,
        token_asset, thumbnail_asset, sort_order, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, family = excluded.family,
        creature_type = excluded.creature_type, size = excluded.size, default_hp = excluded.default_hp,
        hit_dice = excluded.hit_dice, armor_class = excluded.armor_class,
        challenge_rating = excluded.challenge_rating, default_speed = excluded.default_speed,
        walk_speed = excluded.walk_speed, fly_speed = excluded.fly_speed, swim_speed = excluded.swim_speed,
        climb_speed = excluded.climb_speed, burrow_speed = excluded.burrow_speed,
        source_asset = excluded.source_asset, token_asset = excluded.token_asset,
        thumbnail_asset = excluded.thumbnail_asset, is_active = 1, updated_at = excluded.updated_at`,
    ).bind(creature.id, creature.name, creature.family, creature.creatureType, creature.size,
      creature.defaultHp, creature.hitDice, creature.armorClass, creature.challengeRating,
      creature.walk, creature.walk, creature.fly, creature.swim, creature.climb, creature.burrow,
      `r2://${creature.assetKey}`, creature.tokenAsset, creature.thumbnailAsset, sortOrder, now, now);
    if (!creature.reference && creature.actions === null) {
      await catalogWrite.run();
      continue;
    }
    const statements = [catalogWrite];
    if (creature.reference) {
      statements.push(prepareCreatureReferenceUpsert(env.DB, creature.id, creature.reference, now));
    }
    if (creature.actions !== null) {
      statements.push(
        env.DB.prepare("DELETE FROM combat_action_profiles WHERE creature_catalog_id = ?").bind(creature.id),
        ...creature.actions.map((action, index) => env.DB.prepare(
          `INSERT INTO combat_action_profiles
           (id, campaign_character_id, creature_catalog_id, name, resolution_mode, attack_bonus, attack_kind,
            damage_dice_count, damage_die_size, damage_modifier, damage_type, reach_feet, range_feet,
            manual_rider, manual_rider_text, alternate_damage_json, extra_damage_json, source_kind, source_ref, sort_order, is_enabled, created_at, updated_at)
           VALUES (?, NULL, ?, ?, 'attack-vs-ac', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'catalog-import', ?, ?, 1, ?, ?)`,
        ).bind(
          action.id, creature.id, action.values.name, action.values.attackBonus, action.values.attackKind,
          action.values.damage.count, action.values.damage.sides, action.values.damage.modifier,
          action.values.damageType, action.values.reachFeet, action.values.rangeFeet,
          action.values.manualRider ? 1 : 0,
          action.values.manualRiderText,
          action.values.alternateDamage ? JSON.stringify(action.values.alternateDamage) : null,
          JSON.stringify(action.values.extraDamage ?? []), action.sourceRef, index, now, now,
        )),
      );
    }
    await env.DB.batch(statements);
  }
  const total = await env.DB.prepare("SELECT COUNT(*) AS count FROM creature_catalog WHERE is_active = 1")
    .first<{ count: number }>();
  return json({ imported: prepared.map((creature) => creature.id), count: prepared.length, total: total?.count ?? 0 });
}

function cleanCatalogSourceKey(value: unknown): string {
  return typeof value === "string" && /^tokens\/[a-z0-9/_-]+\.png$/i.test(value) ? value : "";
}

function decodeCatalogDisplayImage(value: unknown): Uint8Array | null {
  if (typeof value !== "string" || value.length === 0 || value.length > Math.ceil(CATALOG_DISPLAY_MAX_BYTES * 4 / 3) + 64) return null;
  try {
    const decoded = atob(value.replace(/^data:image\/webp;base64,/i, ""));
    if (decoded.length === 0 || decoded.length > CATALOG_DISPLAY_MAX_BYTES) return null;
    const bytes = new Uint8Array(decoded.length);
    for (let index = 0; index < decoded.length; index += 1) bytes[index] = decoded.charCodeAt(index);
    return inspectCatalogWebp(bytes) ? bytes : null;
  } catch {
    return null;
  }
}

async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", Uint8Array.from(bytes).buffer));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function handleCreatureDisplayAssetImport(request: Request, env: Env): Promise<Response> {
  if (!authorizedCatalogImport(request, env)) {
    return json({ error: "Catalog import authorization failed." }, { status: 401 });
  }
  if (!env.MAP_ASSETS) return json({ error: "Creature asset storage is unavailable." }, { status: 503 });
  await ensureSchema(env);
  if (request.method === "GET") {
    const summary = await env.DB.prepare(
      `SELECT COUNT(*) AS object_count, COALESCE(SUM(byte_length), 0) AS byte_count
       FROM creature_asset_variants WHERE variant = 'display' AND version = 1`,
    ).first<{ object_count: number; byte_count: number }>();
    return json({ variant: "display", version: 1, objectCount: Number(summary?.object_count) || 0, byteCount: Number(summary?.byte_count) || 0 });
  }
  if (request.method !== "POST") {
    return methodNotAllowed("GET, POST");
  }
  const rateLimited = await enforceRateLimit(
    request, env, "catalog-display-import", RATE_LIMIT_POLICIES.catalogDisplayImport, "authorized-importer",
  );
  if (rateLimited) return rateLimited;
  const leaseKey = "catalog-display-import";
  const lease = await acquireOperationLease(env.DB, leaseKey, 120_000);
  if (!lease) return json({ error: "Another display-asset import is already running.", code: "operation_in_progress" }, { status: 409 });
  try {
    return await importCreatureDisplayAssets(request, env, env.MAP_ASSETS);
  } finally {
    await releaseOperationLease(env.DB, leaseKey, lease);
  }
}

async function importCreatureDisplayAssets(request: Request, env: Env, storage: R2Bucket): Promise<Response> {
  const body = await readBoundedJsonObject(request, CATALOG_DISPLAY_IMPORT_JSON_MAX_BYTES);
  const entries = Array.isArray(body.assets) ? body.assets : [];
  if (entries.length === 0 || entries.length > 10) {
    return json({ error: "Import one to ten display assets per batch." }, { status: 400 });
  }
  const prepared: Array<{
    sourceKey: string; displayKey: string; bytes: Uint8Array; width: number; height: number; sha256: string;
  }> = [];
  const sourceKeys = new Set<string>();
  let decodedBytes = 0;
  for (const raw of entries) {
    if (!raw || typeof raw !== "object") return json({ error: "Every display asset must be an object." }, { status: 400 });
    const entry = raw as Record<string, unknown>;
    const sourceKey = cleanCatalogSourceKey(entry.sourceKey);
    const bytes = decodeCatalogDisplayImage(entry.imageBase64);
    const dimensions = bytes ? inspectCatalogWebp(bytes) : null;
    const expectedSha256 = cleanText(entry.sha256, 64).toLowerCase();
    if (!sourceKey || sourceKeys.has(sourceKey) || !bytes || !dimensions || !/^[a-f0-9]{64}$/.test(expectedSha256)) {
      return json({ error: "Display assets require unique catalog PNG source keys and valid bounded WebP bytes." }, { status: 400 });
    }
    const actualSha256 = await sha256Bytes(bytes);
    if (actualSha256 !== expectedSha256 || Number(entry.width) !== dimensions.width || Number(entry.height) !== dimensions.height) {
      return json({ error: `Display asset checksum or dimensions do not match ${sourceKey}.` }, { status: 400 });
    }
    decodedBytes += bytes.byteLength;
    if (decodedBytes > CATALOG_DISPLAY_IMPORT_MAX_DECODED_BYTES) {
      return json({ error: "The decoded display-asset batch is too large." }, { status: 413 });
    }
    sourceKeys.add(sourceKey);
    prepared.push({
      sourceKey,
      displayKey: `creature-catalog/display/${sourceKey.replace(/\.png$/i, ".webp")}`,
      bytes,
      width: dimensions.width,
      height: dimensions.height,
      sha256: actualSha256,
    });
  }
  const catalog = await env.DB.prepare(
    `SELECT id, token_asset FROM creature_catalog
     WHERE token_asset IN (${prepared.map(() => "?").join(", ")})`,
  ).bind(...prepared.map((asset) => `/creature-assets/${asset.sourceKey}`)).all<{ id: string; token_asset: string }>();
  const catalogByAsset = new Map(catalog.results.map((row) => [row.token_asset, row.id]));
  const missing = prepared.filter((asset) => !catalogByAsset.has(`/creature-assets/${asset.sourceKey}`)).map((asset) => asset.sourceKey);
  if (missing.length) return json({ error: "Every display asset must belong to an existing catalog creature.", missing }, { status: 409 });
  const existing = await env.DB.prepare(
    `SELECT creature_catalog_id, r2_key, width, height, byte_length, sha256
     FROM creature_asset_variants WHERE r2_key IN (${prepared.map(() => "?").join(", ")})`,
  ).bind(...prepared.map((asset) => asset.displayKey)).all<{
    creature_catalog_id: string; r2_key: string; width: number; height: number; byte_length: number; sha256: string;
  }>();
  const existingByKey = new Map(existing.results.map((row) => [row.r2_key, row]));
  for (const asset of prepared) {
    const row = existingByKey.get(asset.displayKey);
    if (row && (row.sha256 !== asset.sha256 || row.byte_length !== asset.bytes.byteLength ||
      row.width !== asset.width || row.height !== asset.height ||
      row.creature_catalog_id !== catalogByAsset.get(`/creature-assets/${asset.sourceKey}`))) {
      return json({ error: `Immutable display asset already exists with different metadata: ${asset.displayKey}.` }, { status: 409 });
    }
  }
  const newAssets = prepared.filter((asset) => !existingByKey.has(asset.displayKey));
  const count = await env.DB.prepare("SELECT COUNT(*) AS value FROM creature_asset_variants").first<{ value: number }>();
  if ((Number(count?.value) || 0) + newAssets.length > MAX_CATALOG_ASSET_VARIANTS) {
    return json({ error: "The creature asset-variant catalog has reached its limit." }, { status: 409 });
  }
  const operationId = crypto.randomUUID();
  const newKeys = newAssets.map((asset) => asset.displayKey);
  if (newKeys.length) await createStorageWriteIntent(env.DB, operationId, newKeys, Date.now());
  try {
    for (const asset of prepared) {
      const stored = await storage.head(asset.displayKey);
      const matches = stored?.size === asset.bytes.byteLength && stored.customMetadata?.sha256 === asset.sha256;
      if (!matches) {
        await storage.put(asset.displayKey, asset.bytes, {
          httpMetadata: { contentType: "image/webp", cacheControl: "public, max-age=31536000, immutable" },
          customMetadata: { sha256: asset.sha256, width: String(asset.width), height: String(asset.height), version: "1" },
        });
      }
      const verified = await storage.head(asset.displayKey);
      if (!verified || verified.size !== asset.bytes.byteLength || verified.customMetadata?.sha256 !== asset.sha256) {
        throw new Error(`Stored display asset failed verification: ${asset.displayKey}`);
      }
    }
    if (newAssets.length) {
      const now = Date.now();
      await env.DB.batch([
        ...newAssets.map((asset) => env.DB.prepare(
        `INSERT INTO creature_asset_variants
         (id, creature_catalog_id, variant, version, r2_key, content_type, width, height, byte_length, sha256, created_at, updated_at)
         VALUES (?, ?, 'display', 1, ?, 'image/webp', ?, ?, ?, ?, ?, ?)`,
        ).bind(
          `${catalogByAsset.get(`/creature-assets/${asset.sourceKey}`)}:display:1`,
          catalogByAsset.get(`/creature-assets/${asset.sourceKey}`), asset.displayKey,
          asset.width, asset.height, asset.bytes.byteLength, asset.sha256, now, now,
        )),
        env.DB.prepare("DELETE FROM storage_write_intents WHERE operation_id = ?").bind(operationId),
      ]);
    }
  } catch (error) {
    if (newKeys.length) {
      await abandonStorageWriteIntent(env.DB, operationId, newKeys, "catalog-display-import-failed", Date.now()).catch(() => undefined);
      await reconcileStorageLifecycle(env.DB, storage).catch(() => undefined);
    }
    throw error;
  }
  const total = await env.DB.prepare(
    `SELECT COUNT(*) AS object_count, COALESCE(SUM(byte_length), 0) AS byte_count
     FROM creature_asset_variants WHERE variant = 'display' AND version = 1`,
  ).first<{ object_count: number; byte_count: number }>();
  return json({
    imported: newAssets.length,
    reused: prepared.length - newAssets.length,
    assets: prepared.map((asset) => ({
      creatureId: catalogByAsset.get(`/creature-assets/${asset.sourceKey}`),
      displayKey: asset.displayKey,
      byteLength: asset.bytes.byteLength,
      sha256: asset.sha256,
    })),
    total: { objectCount: Number(total?.object_count) || 0, byteCount: Number(total?.byte_count) || 0 },
  }, { status: newAssets.length ? 201 : 200 });
}

async function handleCreatureCatalogActionImport(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") {
    return methodNotAllowed("POST");
  }
  if (!authorizedCatalogImport(request, env)) {
    return json({ error: "Catalog import authorization failed." }, { status: 401 });
  }
  await ensureSchema(env);
  const rateLimited = await enforceRateLimit(
    request, env, "catalog-action-import", RATE_LIMIT_POLICIES.catalogActionImport, "authorized-importer",
  );
  if (rateLimited) return rateLimited;
  const leaseKey = "catalog-import";
  const lease = await acquireOperationLease(env.DB, leaseKey, 120_000);
  if (!lease) {
    return json({ error: "Another catalog import is already running.", code: "operation_in_progress" }, { status: 409 });
  }
  try {
    const body = await readBoundedJsonObject(request, API_JSON_BODY_MAX_BYTES);
    const prepared = validateCatalogActionImport(body);
    if (!prepared) {
      return json({ error: "Import one to ten creatures with mode 'replace', a dry-run flag, and valid sourced actions." }, { status: 400 });
    }
    const ids = prepared.creatures.map((creature) => creature.creatureId);
    const existing = await env.DB.prepare(
      `SELECT id FROM creature_catalog WHERE id IN (${ids.map(() => "?").join(", ")})`,
    ).bind(...ids).all<{ id: string }>();
    const existingIds = new Set(existing.results.map((row) => row.id));
    const missing = ids.filter((id) => !existingIds.has(id));
    if (missing.length) {
      return json({ error: "Every action owner must already exist in the creature catalog.", missing }, { status: 409 });
    }
    const result = {
      dryRun: prepared.dryRun,
      mode: "replace",
      creatureCount: prepared.creatures.length,
      actionCount: prepared.creatures.reduce((sum, creature) => sum + creature.actions.length, 0),
      creatures: prepared.creatures.map((creature) => ({
        creatureId: creature.creatureId,
        actionCount: creature.actions.length,
      })),
    };
    if (prepared.dryRun) return json(result);
    const now = Date.now();
    await env.DB.batch(prepared.creatures.flatMap((creature) => [
      ...creature.actions.map((action) => env.DB.prepare(
        `INSERT INTO combat_action_profiles
         (id, campaign_character_id, creature_catalog_id, name, resolution_mode, attack_bonus, attack_kind,
          damage_dice_count, damage_die_size, damage_modifier, damage_type, reach_feet, range_feet,
          manual_rider, manual_rider_text, alternate_damage_json, extra_damage_json, source_kind, source_ref,
          sort_order, is_enabled, created_at, updated_at)
         VALUES (?, NULL, ?, ?, 'attack-vs-ac', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'catalog-action-import', ?, ?, 1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, attack_bonus = excluded.attack_bonus,
          attack_kind = excluded.attack_kind, damage_dice_count = excluded.damage_dice_count,
          damage_die_size = excluded.damage_die_size, damage_modifier = excluded.damage_modifier,
          damage_type = excluded.damage_type, reach_feet = excluded.reach_feet,
          range_feet = excluded.range_feet, manual_rider = excluded.manual_rider,
          manual_rider_text = excluded.manual_rider_text,
          alternate_damage_json = excluded.alternate_damage_json, source_kind = excluded.source_kind,
          extra_damage_json = excluded.extra_damage_json,
          source_ref = excluded.source_ref, sort_order = excluded.sort_order, is_enabled = 1,
          updated_at = excluded.updated_at
         WHERE combat_action_profiles.creature_catalog_id IS excluded.creature_catalog_id`,
      ).bind(
        action.id, creature.creatureId, action.values.name, action.values.attackBonus,
        action.values.attackKind, action.values.damage.count, action.values.damage.sides,
        action.values.damage.modifier, action.values.damageType, action.values.reachFeet,
        action.values.rangeFeet, action.values.manualRider ? 1 : 0, action.values.manualRiderText,
        action.values.alternateDamage ? JSON.stringify(action.values.alternateDamage) : null,
        JSON.stringify(action.values.extraDamage ?? []), action.sourceRef, action.sourceActionIndex, now, now,
      )),
      creature.actions.length
        ? env.DB.prepare(
          `DELETE FROM combat_action_profiles
           WHERE creature_catalog_id = ? AND id NOT IN (${creature.actions.map(() => "?").join(", ")})`,
        ).bind(creature.creatureId, ...creature.actions.map((action) => action.id))
        : env.DB.prepare("DELETE FROM combat_action_profiles WHERE creature_catalog_id = ?").bind(creature.creatureId),
    ]));
    return json(result);
  } finally {
    await releaseOperationLease(env.DB, leaseKey, lease);
  }
}

async function isAllowedTokenArt(env: Env, value: unknown): Promise<boolean> {
  const artAsset = typeof value === "string" ? value : "";
  if (artAsset === SPELL_CONE_ART) return false;
  if (CHARACTER_ART_ASSETS.includes(artAsset)) return true;
  if (SPELL_EFFECTS.some((spell) => spell.artAsset === artAsset)) return true;
  if (!artAsset) return false;
  const creature = await env.DB.prepare(
    "SELECT 1 AS found FROM creature_catalog WHERE token_asset = ? AND is_active = 1 LIMIT 1",
  ).bind(canonicalCatalogTokenAsset(artAsset)).first<{ found: number }>();
  return Boolean(creature);
}

async function findEncounter(env: Env, code: string, projectionTime?: number) {
  return env.DB.prepare(
    `SELECT id, campaign_id, code, name, dm_briefing, version, status, map_asset, map_package_json,
            active_map_preset_id, active_map_image_id, active_map_setup_json,
            draft_map_image_id, draft_map_setup_json, draft_updated_at,
            grid_width, grid_height, current_round,
            active_initiative_order, strict_movement, updated_at
            ${projectionTime === undefined ? "" : `, journal_json, EXISTS (
              SELECT 1 FROM annotations WHERE encounter_id = encounters.id AND expires_at <= ?
            ) AS expired`}
     FROM encounters WHERE code = ?
       AND NOT EXISTS (SELECT 1 FROM campaigns c WHERE c.id = encounters.campaign_id AND c.deleted_at IS NOT NULL)`,
  )
    .bind(...(projectionTime === undefined ? [code] : [projectionTime, code]))
    .first<EncounterRow & { journal_json?: string | null; expired?: number }>();
}

function sharedCombatRollFromRow(row: CombatRollRow & { participant_name: string }, viewerId: string, viewerRole: Role): EncounterState["combatRolls"][number] | null {
  let snapshot: Record<string, unknown>;
  try { snapshot = JSON.parse(row.action_snapshot_json) as Record<string, unknown>; } catch { return null; }
  const action = validateCombatActionValues(snapshot);
  const attackDice = jsonDice(row.attack_dice_json, 20);
  const storedDamageDice = jsonDice(row.damage_dice_json, 20);
  if (!action || !attackDice || !storedDamageDice ||
      (row.outcome !== "miss" && row.outcome !== "hit" && row.outcome !== "critical" && row.outcome !== "needs-ac") ||
      (row.roll_mode !== "normal" && row.roll_mode !== "advantage" && row.roll_mode !== "disadvantage")) return null;
  const dmPrivate = Boolean(row.dm_private);
  const canSeePrivateRoll = !dmPrivate || viewerRole === "dm";
  const releasedOutcome = dmPrivate && (row.released_outcome === "miss" || row.released_outcome === "hit" || row.released_outcome === "critical")
    ? row.released_outcome
    : dmPrivate ? null : row.outcome;
  const effectiveOutcome = releasedOutcome ?? row.outcome;
  if (row.damage_rolled_at !== null && action.extraDamage?.length &&
      !validActionDamageDice(action, storedDamageDice, effectiveOutcome === "critical")) return null;
  const projectedAttack = projectCombatAttackDetails({
    dmPrivate,
    viewerRole,
    action,
    attackDice,
    keptD20: row.kept_d20,
    blessDie: row.bless_die,
    attackTotal: row.attack_total,
  });
  return {
    id: row.id,
    attackerTokenId: row.attacker_token_id,
    attackerName: typeof snapshot.attackerName === "string" ? snapshot.attackerName : "Attacker",
    targetTokenId: row.target_token_id,
    targetName: typeof snapshot.targetName === "string" ? snapshot.targetName : "Target",
    participantName: row.participant_name,
    action: projectedAttack.action,
    actionSource: row.action_source === "dm-generic-ad-hoc" ? "dm-ad-hoc"
      : row.action_source.includes("catalog") ? "creature-catalog" : "character",
    rollMode: row.roll_mode,
    attackDice: projectedAttack.attackDice,
    keptD20: projectedAttack.keptD20,
    blessDie: projectedAttack.blessDie,
    attackTotal: projectedAttack.attackTotal,
    outcome: effectiveOutcome,
    calculatedOutcome: dmPrivate && viewerRole === "dm" ? row.outcome : null,
    releasedOutcome,
    rollPrivacy: dmPrivate ? viewerRole === "dm" ? "dm-private" : "dm-summary" : "public",
    canReleaseOutcome: dmPrivate && viewerRole === "dm" && row.damage_rolled_at === null &&
      (releasedOutcome === null || releasedOutcome === "hit" || releasedOutcome === "critical"),
    damageDice: row.damage_rolled_at === null || !canSeePrivateRoll ? [] : storedDamageDice,
    damageTotal: row.damage_rolled_at === null || !canSeePrivateRoll ? null : row.damage_total,
    damageRolledAt: canSeePrivateRoll ? row.damage_rolled_at : null,
    canRollDamage: row.damage_rolled_at === null && (effectiveOutcome === "hit" || effectiveOutcome === "critical") &&
      row.participant_id === viewerId,
    inTurn: Boolean(row.in_turn),
    createdAt: row.created_at,
  };
}

function jsonDice(value: string, sides: number): number[] | null {
  try {
    const dice = JSON.parse(value);
    return Array.isArray(dice) && dice.length <= 40 && dice.every((die) => Number.isInteger(die) && die >= 1 && die <= sides)
      ? dice as number[] : null;
  } catch { return null; }
}

function isDamageAdjudication(value: unknown): value is DamageAdjudication {
  return value === "apply" || value === "resistant" || value === "vulnerable" ||
    value === "immune" || value === "adjust" || value === "reject" || value === "cancel";
}

async function handleEncounterList(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET") {
    return methodNotAllowed("GET");
  }
  await ensureSchema(env);
  const identity = await authenticatedIdentity(request, env);
  if (!identity) return json({ error: "Sign in to see encounters." }, { status: 401 });
  const rateLimited = await enforceRateLimit(request, env, "encounter-list", RATE_LIMIT_POLICIES.authRead, identity.id);
  if (rateLimited) return rateLimited;
  const encounters = await env.DB.prepare(
    `SELECT e.code, e.name, e.status, e.updated_at
     FROM encounters e
     JOIN campaign_memberships cm ON cm.campaign_id = e.campaign_id
     JOIN campaigns c ON c.id = e.campaign_id AND c.deleted_at IS NULL
     WHERE cm.identity_id = ?
     ORDER BY e.updated_at DESC, e.name, e.code LIMIT ?`,
  ).bind(identity.id, MAX_SCENARIOS).all<{ code: string; name: string; status: "setup" | "active" | "paused"; updated_at: number }>();
  return json({ items: encounters.results.map((encounter) => ({
    code: encounter.code,
    name: encounter.name,
    status: encounter.status,
    updatedAt: encounter.updated_at,
  })) });
}

type EncounterHeader = Pick<EncounterRow, "id" | "code" | "version">;

type RawLivePreviewRow = {
  token_id: string;
  participant_id: string;
  participant_name: string;
  x: number;
  y: number;
  altitude: number;
  spell_cone_direction: number | null;
  spell_cone_range: number | null;
  spell_cone_angle: number | null;
  spell_area_size: string | null;
  updated_at: number;
};

function mapRawPreviewRow(row: RawLivePreviewRow): RemoteTokenPreview {
  return {
    tokenId: row.token_id,
    participantId: row.participant_id,
    participantName: row.participant_name,
    x: row.x,
    y: row.y,
    altitude: row.altitude,
    ...(row.spell_cone_direction !== null ? { spellConeDirection: row.spell_cone_direction } : {}),
    ...(row.spell_cone_range !== null ? { spellConeRange: row.spell_cone_range } : {}),
    ...(row.spell_cone_angle !== null ? { spellConeAngle: row.spell_cone_angle } : {}),
    ...(row.spell_area_size !== null ? { spellAreaSize: row.spell_area_size as RemoteTokenPreview["spellAreaSize"] } : {}),
    updatedAt: row.updated_at,
  };
}

async function encounterSessionWithPreviews(request: Request, env: Env, code: string, now: number) {
  const id = cleanId(request.headers.get("x-participant-id"));
  const secret = cleanId(request.headers.get("x-session-secret"));
  const row = await env.DB.prepare(
    `SELECT e.id AS encounter_id, e.code, e.version, p.id, p.name, p.role, p.identity_id,
            p.authenticated_actor_identity_id, p.qa_persona, p.campaign_membership_id,
            (
              SELECT json_group_array(json_object(
                'token_id', lp.token_id,
                'participant_id', lp.participant_id,
                'participant_name', lp.participant_name,
                'x', lp.x,
                'y', lp.y,
                'altitude', lp.altitude,
                'spell_cone_direction', lp.spell_cone_direction,
                'spell_cone_range', lp.spell_cone_range,
                'spell_cone_angle', lp.spell_cone_angle,
                'spell_area_size', lp.spell_area_size,
                'updated_at', lp.updated_at
              ))
              FROM (
                SELECT token_id, participant_id, participant_name, x, y, altitude,
                       spell_cone_direction, spell_cone_range, spell_cone_angle, spell_area_size, updated_at
                FROM encounter_live_previews
                WHERE encounter_id = e.id AND expires_at > ? AND participant_id <> ?
                LIMIT ?
              ) lp
            ) AS live_previews_json
     FROM encounters e LEFT JOIN participants p
       ON p.encounter_id = e.id AND p.id = ? AND p.session_secret = ?
       AND (p.qa_persona IS NULL OR p.last_seen_at > ?)
     WHERE e.code = ? AND NOT EXISTS (
       SELECT 1 FROM campaigns c WHERE c.id = e.campaign_id AND c.deleted_at IS NOT NULL
     )`,
  ).bind(now, id || "", MAX_LIVE_PREVIEWS_PER_ENCOUNTER, id || null, secret || null, now - QA_SESSION_TTL_MS, code)
    .first<ParticipantRow & { encounter_id: string; code: string; version: number; live_previews_json?: string | null }>();
  let rawPreviews: RawLivePreviewRow[] = [];
  if (row?.id && row.live_previews_json && row.live_previews_json !== "[]") {
    try {
      const parsed = JSON.parse(row.live_previews_json);
      if (Array.isArray(parsed)) rawPreviews = parsed as RawLivePreviewRow[];
    } catch {
      rawPreviews = [];
    }
  }
  return {
    encounter: row && { id: row.encounter_id, code: row.code, version: row.version },
    participant: row?.id ? row : null,
    rawPreviews,
  };
}

// Preview positions change independently of committed sight. Reuse only the
// viewer-specific visibility decision inputs for this exact encounter version.
type PreviewSight = {
  visible: Set<string>;
  fog: ReturnType<typeof visibilityForViewer>;
  expires: number;
};
const previewSight = new Map<string, PreviewSight>();

async function filterLivePreviewsForViewer(
  env: Env,
  encounterId: string,
  viewer: ParticipantRow,
  version: number,
  rawPreviews: RawLivePreviewRow[],
): Promise<RemoteTokenPreview[]> {
  if (rawPreviews.length === 0) return [];
  if (viewer.role === "dm") return rawPreviews.map(mapRawPreviewRow);
  const key = JSON.stringify([encounterId, version, viewer.id, viewer.identity_id]);
  const cached = previewSight.get(key);
  const project = (sight: PreviewSight) => rawPreviews
    .filter(row => sight.visible.has(row.token_id) && pointVisibleToViewer(row, sight.fog))
    .map(mapRawPreviewRow);
  if (cached && cached.expires > Date.now()) return project(cached);

  const [metaResult, tokenResult, controllerResult] = await env.DB.batch([
    env.DB.prepare(
      `SELECT grid_width, grid_height, active_map_setup_json, map_package_json
       FROM encounters WHERE id = ? AND version = ?`,
    ).bind(encounterId, version),
    env.DB.prepare(
      "SELECT id, x, y, kind, is_hidden, summoner_token_id, campaign_character_id FROM tokens WHERE encounter_id = ?",
    ).bind(encounterId),
    env.DB.prepare(
      `SELECT cc.id AS character_id, cm.identity_id, i.display_name
       FROM campaign_characters cc
       JOIN campaign_memberships cm ON cm.id = cc.controller_membership_id
       JOIN identities i ON i.id = cm.identity_id
       WHERE cc.campaign_id = (SELECT campaign_id FROM encounters WHERE id = ?) AND cc.is_active = 1`,
    ).bind(encounterId),
  ]);
  const meta = metaResult.results[0] as EncounterRow | undefined;
  if (!meta) return [];
  const setup = (meta.active_map_setup_json
    ? parseStoredMapSetup(meta.active_map_setup_json, meta.grid_width, meta.grid_height)
    : null) ?? readMapPackage(meta.map_package_json);
  if (!setup && (meta.active_map_setup_json || meta.map_package_json)) return [];
  const fog = setup?.fog;
  const tokens = tokenResult.results as TokenRow[];
  const tokenById = new Map(tokens.map((t) => [t.id, t]));
  const controllerByCharacterId = new Map(
    ((controllerResult.results ?? []) as Array<{ character_id: string; identity_id: string; display_name: string }>)
      .map((c) => [c.character_id, { identityId: c.identity_id, name: c.display_name }]),
  );
  const dmFallback = { identityId: null, name: "Dungeon Master" };
  const visibilityTokens = tokens.map((token) => ({
    x: token.x,
    y: token.y,
    kind: token.kind,
    controlledByViewer: Boolean(identityControlsToken(
      viewer,
      resolveTokenController(token, tokenById, controllerByCharacterId, dmFallback),
    )),
  }));
  const visibility = visibilityForViewer(
    fog ? { width: meta.grid_width, height: meta.grid_height, fog } : null, visibilityTokens, viewer,
  );
  const sight = {
    visible: new Set(tokens.filter(token => !token.is_hidden && pointVisibleToViewer(token, visibility)).map(token => token.id)),
    fog: visibility,
    expires: Date.now() + LIVE_PREVIEW_TTL_MS,
  };
  if (previewSight.size >= 16) previewSight.delete(previewSight.keys().next().value!);
  previewSight.set(key, sight);
  return project(sight);
}

// Keep the most frequent read independent of the size of the map, briefing and
// draft. The left join distinguishes a missing encounter from an invalid session.
async function encounterSession(request: Request, env: Env, code: string) {
  const id = cleanId(request.headers.get("x-participant-id"));
  const secret = cleanId(request.headers.get("x-session-secret"));
  const row = await env.DB.prepare(
    `SELECT e.id AS encounter_id, e.code, e.version, p.id, p.name, p.role, p.identity_id,
            p.authenticated_actor_identity_id, p.qa_persona, p.campaign_membership_id
     FROM encounters e LEFT JOIN participants p
       ON p.encounter_id = e.id AND p.id = ? AND p.session_secret = ?
       AND (p.qa_persona IS NULL OR p.last_seen_at > ?)
     WHERE e.code = ? AND NOT EXISTS (
       SELECT 1 FROM campaigns c WHERE c.id = e.campaign_id AND c.deleted_at IS NOT NULL
     )`,
  ).bind(id || null, secret || null, Date.now() - QA_SESSION_TTL_MS, code)
    .first<ParticipantRow & { encounter_id: string; code: string; version: number }>();
  return {
    encounter: row && { id: row.encounter_id, code: row.code, version: row.version },
    participant: row?.id ? row : null,
  };
}

async function handleHandoutUpload(request: Request, env: Env, code: string): Promise<Response> {
  if (request.method !== "POST") {
    return methodNotAllowed("POST");
  }
  await ensureSchema(env);
  const { encounter, participant } = await encounterSession(request, env, code);
  if (!encounter) return json({ error: "Encounter not found." }, { status: 404 });
  if (!participant) return json({ error: "Participant session is invalid." }, { status: 401 });
  if (participant.role !== "dm") return json({ error: "Only the DM can prepare handouts." }, { status: 403 });
  if (!env.MAP_ASSETS) return json({ error: "Handout storage is unavailable." }, { status: 503 });
  const rateLimited = await enforceRateLimit(
    request,
    env,
    `handout-upload:${encounter.id}`,
    RATE_LIMIT_POLICIES.handoutUpload,
    participant.id,
  );
  if (rateLimited) return rateLimited;
  const leaseKey = `handout-upload:${encounter.id}`;
  const lease = await acquireOperationLease(env.DB, leaseKey, 60_000);
  if (!lease) {
    return json({ error: "Another handout upload is already running.", code: "operation_in_progress" }, { status: 409 });
  }
  try {
    return await persistHandoutUpload(request, env, env.MAP_ASSETS, encounter, participant);
  } finally {
    await releaseOperationLease(env.DB, leaseKey, lease);
  }
}

async function persistHandoutUpload(
  request: Request,
  env: Env,
  storage: R2Bucket,
  encounter: EncounterHeader,
  participant: ParticipantRow,
): Promise<Response> {
  const form = await readBoundedFormData(request, HANDOUT_MULTIPART_MAX_BYTES);
  const title = cleanHandoutTitle(form.get("title"));
  const replaceId = cleanId(form.get("replaceId"));
  const display = form.get("display");
  const thumbnail = form.get("thumbnail");
  if (!title) return json({ error: "Give the handout a title." }, { status: 400 });
  if (!(display instanceof Blob) || !(thumbnail instanceof Blob)) {
    return json({ error: "Both prepared handout images are required." }, { status: 400 });
  }
  const replacedHandout = replaceId
    ? await env.DB.prepare(
        `SELECT id, display_key, thumbnail_key
         FROM handouts WHERE id = ? AND encounter_id = ? AND deleted_at IS NULL`,
      ).bind(replaceId, encounter.id).first<Pick<HandoutRow, "id" | "display_key" | "thumbnail_key">>()
    : null;
  if (replaceId && !replacedHandout) return json({ error: "The handout to replace was not found." }, { status: 404 });
  if (!replacedHandout) {
    const existing = await env.DB.prepare(
      "SELECT COUNT(*) AS value FROM handouts WHERE encounter_id = ? AND deleted_at IS NULL",
    ).bind(encounter.id).first<{ value: number }>();
    if ((Number(existing?.value) || 0) >= HANDOUT_MAX_PER_SCENARIO) {
      return json({ error: `This encounter already has ${HANDOUT_MAX_PER_SCENARIO} handouts.` }, { status: 409 });
    }
  }
  if (display.size > HANDOUT_DISPLAY_MAX_BYTES || thumbnail.size > HANDOUT_THUMBNAIL_MAX_BYTES) {
    return json({ error: "The prepared handout images are too large." }, { status: 413 });
  }
  const [displayBuffer, thumbnailBuffer] = await Promise.all([display.arrayBuffer(), thumbnail.arrayBuffer()]);
  const displayBytes = new Uint8Array(displayBuffer);
  const thumbnailBytes = new Uint8Array(thumbnailBuffer);
  if (display.type !== thumbnail.type) {
    return json({ error: "The prepared handout images must use the same format." }, { status: 400 });
  }
  const storedMimeType = display.type;
  const displaySize = inspectStoredHandout(displayBytes, storedMimeType);
  const thumbnailSize = inspectStoredHandout(thumbnailBytes, storedMimeType);
  const displayError = storedHandoutVariantError({
    variant: "display",
    contentType: display.type,
    byteLength: displayBytes.byteLength,
    width: displaySize?.width,
    height: displaySize?.height,
  });
  const thumbnailError = storedHandoutVariantError({
    variant: "thumbnail",
    contentType: thumbnail.type,
    byteLength: thumbnailBytes.byteLength,
    width: thumbnailSize?.width,
    height: thumbnailSize?.height,
  });
  if (displayError || thumbnailError || !displaySize || !thumbnailSize) {
    return json({ error: displayError || thumbnailError || "The prepared handout is invalid." }, { status: 400 });
  }
  const handoutId = replacedHandout?.id ?? crypto.randomUUID();
  const storagePrefix = `handouts/${encounter.id}/${handoutId}/${crypto.randomUUID()}`;
  const fileExtension = storedMimeType === "image/jpeg" ? "jpg" : "webp";
  const displayKey = `${storagePrefix}/display.${fileExtension}`;
  const thumbnailKey = `${storagePrefix}/thumbnail.${fileExtension}`;
  const now = Date.now();
  const operationId = crypto.randomUUID();
  const newKeys = [displayKey, thumbnailKey];
  await createStorageWriteIntent(env.DB, operationId, newKeys, now);
  try {
    await Promise.all([
      storage.put(displayKey, displayBytes, {
        httpMetadata: { contentType: storedMimeType, cacheControl: "private, no-store" },
      }),
      storage.put(thumbnailKey, thumbnailBytes, {
        httpMetadata: { contentType: storedMimeType, cacheControl: "private, no-store" },
      }),
    ]);
    const unitOfWork = createD1MutationUnitOfWork(env.DB);
    const mutationDb = unitOfWork.database;
    if (replacedHandout) {
      await mutationDb.prepare(
        `UPDATE handouts SET title = ?, display_key = ?, thumbnail_key = ?, mime_type = ?,
                width = ?, height = ?, display_bytes = ?, thumbnail_bytes = ?, updated_at = ?
         WHERE id = ? AND encounter_id = ? AND deleted_at IS NULL`,
      ).bind(title, displayKey, thumbnailKey, storedMimeType, displaySize.width, displaySize.height,
        displayBytes.byteLength, thumbnailBytes.byteLength, now, handoutId, encounter.id).run();
    } else {
      await mutationDb.prepare(
        `INSERT INTO handouts
         (id, encounter_id, title, display_key, thumbnail_key, mime_type, width, height,
          display_bytes, thumbnail_bytes, created_by, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      ).bind(
        handoutId,
        encounter.id,
        title,
        displayKey,
        thumbnailKey,
        storedMimeType,
        displaySize.width,
        displaySize.height,
        displayBytes.byteLength,
        thumbnailBytes.byteLength,
        participant.id,
        now,
        now,
      ).run();
    }
    if (replacedHandout) {
      await mutationDb.batch([
        queueStorageCleanupStatement(mutationDb, replacedHandout.display_key, "handout-replaced", now),
        queueStorageCleanupStatement(mutationDb, replacedHandout.thumbnail_key, "handout-replaced", now),
      ]);
    }
    await mutationDb.prepare(
      "DELETE FROM storage_write_intents WHERE operation_id = ?",
    ).bind(operationId).run();
    await unitOfWork.commit({
      encounterId: encounter.id,
      expectedVersion: encounter.version,
      participantId: participant.id,
      actionType: replacedHandout ? "handout_replaced" : "handout_uploaded",
      actionPayload: { handoutId, title },
      now,
    });
  } catch (error) {
    await abandonStorageWriteIntent(env.DB, operationId, newKeys, "handout-write-failed", Date.now())
      .catch(() => undefined);
    await reconcileStorageLifecycle(env.DB, storage).catch(() => undefined);
    if (error instanceof MutationConflictError) {
      return json({
        error: error.message,
        code: "shared_state_conflict",
        state: await encounterState(env, encounter.code, participant),
      }, { status: 409 });
    }
    if (String(error).includes("resource_limit:active_handouts")) {
      return json({
        error: `This encounter already has ${HANDOUT_MAX_PER_SCENARIO} handouts.`,
      }, { status: 409 });
    }
    throw error;
  }
  await reconcileStorageLifecycle(env.DB, storage).catch(() => undefined);
  return json({ handoutId, replaced: Boolean(replacedHandout), state: await encounterState(env, encounter.code, participant) }, { status: replacedHandout ? 200 : 201 });
}

async function handleHandoutAsset(
  request: Request,
  env: Env,
  code: string,
  handoutId: string,
  variant: "thumbnail" | "display",
): Promise<Response> {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: { allow: "GET" } });
  await ensureSchema(env);
  const { encounter, participant } = await encounterSession(request, env, code);
  if (!encounter) return new Response("Not found", { status: 404 });
  if (!participant) return new Response("Unauthorized", { status: 401 });
  const rateLimited = await enforceRateLimit(
    request,
    env,
    `handout-read:${encounter.id}`,
    RATE_LIMIT_POLICIES.authenticatedProjection,
    participant.id,
  );
  if (rateLimited) return rateLimited;
  const handout = await env.DB.prepare(
    `SELECT id, title, display_key, thumbnail_key, mime_type, width, height,
            display_bytes, thumbnail_bytes, created_by, created_at, updated_at, deleted_at
     FROM handouts WHERE id = ? AND encounter_id = ?`,
  ).bind(cleanId(handoutId), encounter.id).first<HandoutRow>();
  if (!handout || handout.deleted_at !== null) return new Response("Not found", { status: 404 });
  if (participant.role !== "dm") {
    const delivery = await env.DB.prepare(
      `SELECT sender_name, recipient_name
       FROM chat_messages
       WHERE encounter_id = ? AND handout_id = ?
         AND (recipient_name IS NULL OR sender_name = ? OR recipient_name = ?)
       ORDER BY created_at DESC LIMIT 1`,
    ).bind(encounter.id, handout.id, participant.name, participant.name)
      .first<{ sender_name: string; recipient_name: string | null }>();
    if (!delivery || !handoutVisibleToViewer({ senderName: delivery.sender_name, recipientName: delivery.recipient_name }, participant)) {
      return new Response("Forbidden", { status: 403 });
    }
  }
  if (!env.MAP_ASSETS) return new Response("Handout storage unavailable", { status: 503 });
  const stored = await env.MAP_ASSETS.get(variant === "thumbnail" ? handout.thumbnail_key : handout.display_key);
  if (!stored) return new Response("Not found", { status: 404 });
  return new Response(stored.body, {
    headers: {
      "cache-control": "private, no-store",
      "content-type": handout.mime_type,
      "content-disposition": "inline",
      "x-content-type-options": "nosniff",
    },
  });
}

async function projectionHeader(env: Env, code: string) {
  const now = Date.now();
  const encounter = await findEncounter(env, code, now);
  if (!encounter?.expired) return encounter;
  await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM annotations
       WHERE encounter_id = ? AND expires_at IS NOT NULL AND expires_at <= ?`,
    ).bind(encounter.id, now),
    env.DB.prepare(
      "UPDATE encounters SET version = version + 1, updated_at = ? WHERE id = ?",
    ).bind(now, encounter.id),
  ]);
  return findEncounter(env, code, now);
}

async function encounterState(
  env: Env,
  code: string,
  viewer: ParticipantRow,
  telemetry?: ApiRequestTelemetry,
): Promise<EncounterState | null> {
  const projectionStartedAt = performance.now();
  const encounter = await projectionHeader(env, code);
  if (!encounter) return null;
  const dm = viewer.role === "dm";
  const {
    tokens, characterControllers, dungeonMaster, effects, annotations, recentChatMessages, handouts,
    history, mapImageRows, actionRows, rollRows, proposalRows, table, journal,
  } = await readProjection(env.DB, encounter, viewer);
  const availableHistory = historyStacks(history);
  const mapImageById = new Map(mapImageRows.map((row) => [row.id, row]));
  const activeMapPackage = hydrateStoredMap(
    encounter.active_map_image_id ? mapImageById.get(encounter.active_map_image_id) ?? null : null,
    encounter.active_map_setup_json,
  ) ?? readMapPackage(encounter.map_package_json);
  const draftMapPackage = dm
    ? hydrateStoredMap(
        encounter.draft_map_image_id ? mapImageById.get(encounter.draft_map_image_id) ?? null : null,
        encounter.draft_map_setup_json,
      ) ?? activeMapPackage
    : null;

  const tokenById = new Map(tokens.map((token) => [token.id, token]));
  const controllerByCharacterId = new Map(characterControllers.map((controller) => [
    controller.character_id,
    { ...controller, identityId: controller.identity_id, name: controller.display_name },
  ]));
  const effectsByToken = indexRowsByKey(effects, (effect) => effect.token_id);
  const dungeonMasterController = {
    identityId: dungeonMaster?.identity_id ?? null,
    name: dungeonMaster?.name ?? "Dungeon Master",
  };
  const controllers = new Map<string, { identityId: string | null; name: string }>();
  const controller = (token: TokenRow): { identityId: string | null; name: string } => {
    const cached = controllers.get(token.id);
    if (cached) return cached;
    const value = resolveTokenController(token, tokenById, controllerByCharacterId, dungeonMasterController);
    controllers.set(token.id, value);
    return value;
  };
  const viewerControls = (token: TokenRow) => Boolean(
    identityControlsToken(viewer, controller(token)),
  );
  const visibilityTokens = tokens.map((token) => ({
    x: token.x, y: token.y, kind: token.kind, controlledByViewer: viewerControls(token),
  }));
  const fogVisibility = visibilityForViewer(activeMapPackage, visibilityTokens, viewer) as EncounterState["encounter"]["fogVisibility"];
  const visibleTokens = tokens.filter(
    (token) =>
      ((!token.is_hidden || dm || (token.kind !== SPELL_EFFECT_KIND && viewerControls(token))) &&
      (dm || viewerControls(token) || pointVisibleToViewer(token, fogVisibility))),
  );
  const proposalByRollId = new Map(proposalRows.map((proposal) => [proposal.roll_id, proposal]));
  const projectedRollRows = rollRows.filter((row) => combatRollDisclosure({
    dmPrivate: Boolean(row.dm_private),
    viewerRole: viewer.role,
    outcomeReleased: row.outcome_released_at !== null,
    proposalStatus: proposalByRollId.get(row.id)?.status ?? null,
  }).includeRoll);
  const controlled = visibleTokens.filter(viewerControls);
  const allowedActionOwners = new Set(controlled.flatMap((token) => [
    token.campaign_character_id && `character:${token.campaign_character_id}`,
    token.catalog_creature_id && `creature:${token.catalog_creature_id}`,
  ]));
  const byCharacter = indexRowsByKey(visibleTokens, (token) => token.campaign_character_id);
  const byCreature = indexRowsByKey(visibleTokens, (token) => token.catalog_creature_id);
  const combatActions = actionRows.flatMap((row) => {
    const action = combatActionFromRow(row);
    if (!action || !allowedActionOwners.has(`${action.ownerType}:${action.ownerId}`)) return [];
    const owners = action.ownerType === "character" ? byCharacter : byCreature;
    return [{ ...action, applicableTokenIds: (owners.get(action.ownerId) ?? []).map((token) => token.id) }];
  });
  const combatRolls = projectedRollRows.flatMap((row) => {
    const target = tokenById.get(row.target_token_id);
    if (!target) return [];
    const roll = sharedCombatRollFromRow(row, viewer.id, viewer.role);
    if (!roll) return [];
    const proposal = proposalByRollId.get(row.id) ?? null;
    if (row.dm_private && viewer.role !== "dm") {
      const released = proposal !== null && proposal.status !== "pending" && proposal.resolved_at !== null;
      return [{
        ...roll,
        damageDice: [],
        damageTotal: released ? proposal.final_damage : null,
        damageRolledAt: released ? proposal.resolved_at : null,
      }];
    }
    const damage = projectCombatDamageValues({
      damageDice: roll.damageDice,
      rolledDamage: row.damage_total,
      finalDamage: proposal?.final_damage ?? null,
      proposalStatus: proposal?.status ?? null,
      canSeePrivateAdjudication: viewer.role === "dm",
      canSeeRolledDamage: row.damage_rolled_at !== null,
      controlsTarget: viewerControls(target),
    });
    return [{ ...roll, damageDice: damage.damageDice, damageTotal: damage.damageTotal }];
  });
  const projectedRollRowById = new Map(projectedRollRows.map((row) => [row.id, row]));
  const damageProposals = proposalRows.filter((row) => {
    const roll = projectedRollRowById.get(row.roll_id);
    if (!roll) return false;
    return Boolean(combatRollDisclosure({
      dmPrivate: Boolean(roll?.dm_private),
      viewerRole: viewer.role,
      outcomeReleased: roll?.outcome_released_at !== null,
      proposalStatus: row.status,
    }).includeDamageProposal);
  }).map((row) => {
    const target = tokenById.get(row.target_token_id);
    const roll = projectedRollRowById.get(row.roll_id);
    // Everyone receives the DM's released total, even spectators. The raw
    // roll and the adjudication remain private.
    const damage = roll?.dm_private && !dm ? {
      proposalRolledDamage: row.final_damage, proposalFinalDamage: row.final_damage,
    } : projectCombatDamageValues({
      damageDice: [],
      rolledDamage: row.rolled_damage,
      finalDamage: row.final_damage,
      proposalStatus: row.status,
      canSeePrivateAdjudication: dm,
      canSeeRolledDamage: true,
      controlsTarget: Boolean(target && viewerControls(target)),
    });
    const adjudication = projectDamageAdjudication({
      status: row.status,
      adjudicationMethod: isDamageAdjudication(row.adjudication_method) ? row.adjudication_method : null,
      adjudicationNote: row.adjudication_note,
      canSeePrivateAdjudication: dm,
    });
    return {
      id: row.id,
      rollId: row.roll_id,
      targetTokenId: row.target_token_id,
      ...adjudication,
      rolledDamage: damage.proposalRolledDamage,
      finalDamage: damage.proposalFinalDamage,
      concentrationCheckRequired: Boolean(row.concentration_check_required),
      createdAt: row.created_at,
      resolvedAt: row.resolved_at,
    };
  });
  const projectedState: EncounterState = {
    table,
    journal: projectJournal(journal, dm, new Set(controlled.map(t => t.id)), new Set(visibleTokens.map(t => t.id))),
    encounter: {
      code: encounter.code,
      name: encounter.name,
      dmBriefing: dm ? encounter.dm_briefing : null,
      version: encounter.version,
      status: encounter.status,
      mapPackage: mapPackageForViewer(activeMapPackage, viewer),
      mapDraft: draftMapPackage,
      draftUpdatedAt: dm ? encounter.draft_updated_at : null,
      currentRound: encounter.current_round,
      activeInitiativeOrder: encounter.active_initiative_order,
      strictMovement: Boolean(encounter.strict_movement),
      fogVisibility,
      updatedAt: encounter.updated_at,
    },
    grid: { width: encounter.grid_width, height: encounter.grid_height, feetPerCell: 5 },
    viewer: { id: viewer.id, role: viewer.role },
    combatActions: [...combatActions, ...controlled.flatMap(encounterProfiles)],
    combatRolls,
    damageProposals,
    spellConeHints: viewer.role === "player" ? tokens.flatMap((token) => {
      if (!token.is_hidden || token.kind !== SPELL_EFFECT_KIND || token.art_asset !== SPELL_CONE_ART ||
          !pointVisibleToViewer(token, fogVisibility)) return [];
      const cone = readSpellCone(token.spell_cone_json);
      return cone.directionHint ? [{ x: token.x, y: token.y, directionDegrees: cone.directionDegrees }] : [];
    }) : [],
    undo: {
      available: availableHistory.undo.length,
      redoAvailable: availableHistory.redo.length,
      lastAction: availableHistory.undo[0]?.action_type ?? null,
      nextRedoAction: availableHistory.redo[0]?.action_type ?? null,
    },
    tokens: visibleTokens.map((token) => {
      const controlledByViewer = viewerControls(token);
      const canSeePrivateStats = dm || controlledByViewer;
      const hero = canSeePrivateStats && token.hero_json ? JSON.parse(token.hero_json) : undefined;
      const sheetCharacter = token.campaign_character_id ? controllerByCharacterId.get(token.campaign_character_id) : undefined;
      const cone = token.kind === SPELL_EFFECT_KIND && token.art_asset === SPELL_CONE_ART
        ? readSpellCone(token.spell_cone_json)
        : null;
      return {
        id: token.id,
        newerSheet: dm && hero && sheetCharacter?.hero_revision !== hero.revision ? true : undefined,
        hero,
        catalogCreatureId: canSeePrivateStats ? token.catalog_creature_id ?? undefined : undefined,
        campaignCharacterId: canSeePrivateStats ? token.campaign_character_id ?? null : null,
        beyond20CharacterId: canSeePrivateStats ? sheetCharacter?.beyond20_character_id ?? null : null,
        canSyncBeyond20: Boolean(sheetCharacter && viewer.identity_id === sheetCharacter.identity_id && !token.summoner_token_id),
        name: token.name,
        x: token.x,
        y: token.y,
        artAsset: catalogDisplayAssetUrl(token.art_asset),
        kind: token.kind,
        size: token.size,
        speed: token.speed,
        flySpeed: token.fly_speed,
        swimSpeed: token.swim_speed,
        climbSpeed: token.climb_speed,
        burrowSpeed: token.burrow_speed,
        armorClass: canSeePrivateStats ? token.armor_class : null,
        hp: canSeePrivateStats ? token.hp : null,
        maxHp: canSeePrivateStats ? token.max_hp : null,
        temporaryHp: canSeePrivateStats ? token.temporary_hp : null,
        healthState: healthBand(token.hp, token.max_hp),
        hidden: Boolean(token.is_hidden),
        ...(cone ? {
          spellCone: { rangeFeet: cone.rangeFeet, angleDegrees: cone.angleDegrees, directionDegrees: cone.directionDegrees },
          ...(dm ? { spellConeDirectionHint: Boolean(cone.directionHint) } : {}),
        } : {}),
        summonerTokenId: token.summoner_token_id,
        initiative: token.initiative,
        initiativeGroupId: token.initiative_group_id,
        initiativeOrder: token.initiative_order,
        turnComplete: Boolean(token.turn_complete),
        altitude: token.altitude,
        movementUsed: token.movement_used,
        movementOrigin: token.movement_origin_x === null || token.movement_origin_x === undefined || token.movement_origin_y === null || token.movement_origin_y === undefined
          ? null
          : { x: token.movement_origin_x, y: token.movement_origin_y },
        effects: (effectsByToken.get(token.id) ?? [])
          .map((effect) => ({
            id: effect.id,
            name: effect.name,
            type: effect.effect_type,
            durationRounds: effect.duration_rounds,
            expiresRound: effect.expires_round,
            reminderTiming: effect.reminder_timing,
            due:
              effect.expires_round !== null &&
              effect.expires_round <= encounter.current_round,
          })),
        controller: { name: controller(token).name },
        controlledByViewer,
      };
    }),
    annotations: annotations.filter((annotation) =>
      annotationGeometryIsBounded({
        type: annotation.annotation_type,
        x: annotation.x,
        y: annotation.y,
        x2: annotation.x2,
        y2: annotation.y2,
      }, encounter.grid_width, encounter.grid_height) &&
      (dm || pointVisibleToViewer(annotation, fogVisibility)),
    ).map((annotation) => ({
      id: annotation.id,
      type: annotation.annotation_type,
      x: annotation.x,
      y: annotation.y,
      x2: annotation.x2,
      y2: annotation.y2,
      color: annotation.color,
      label: annotation.label,
      createdBy: annotation.created_by,
      expiresAt: annotation.expires_at,
    })),
    chatMessages: recentChatMessages
      .filter((message) => chatMessageVisibleToViewer({
        senderName: message.sender_name,
        recipientName: message.recipient_name,
      }, viewer))
      .reverse()
      .map((message) => ({
        id: message.id,
        senderName: message.sender_name,
        senderRole: message.sender_role,
        recipientName: message.recipient_name,
        body: message.body,
        showImmediately: message.show_immediately === 1,
        handout: message.handout_id && message.handout_title ? {
          id: message.handout_id,
          title: message.handout_title,
          width: message.handout_width,
          height: message.handout_height,
          updatedAt: message.handout_updated_at,
          available: message.handout_deleted_at === null,
        } : null,
        createdAt: message.created_at,
      })),
    handouts: handouts.map((handout) => ({
      id: handout.id,
      title: handout.title,
      width: handout.width,
      height: handout.height,
      displayBytes: handout.display_bytes,
      thumbnailBytes: handout.thumbnail_bytes,
      messageCount: Number(handout.message_count) || 0,
      createdAt: handout.created_at,
      updatedAt: handout.updated_at,
    })),
    mapImages: dm
      ? mapImageRows.flatMap((row) => {
          const image = mapImageFromRow(row);
          return image ? [image] : [];
        })
      : [],
    availableArt: [...new Set([
      ...CHARACTER_ART_ASSETS,
      ...visibleTokens.flatMap((token) => token.art_asset ? [token.art_asset] : []),
    ])],
  };
  if (telemetry) {
    telemetry.projection = {
      durationMs: Math.max(0, performance.now() - projectionStartedAt),
      collectionReads: 8 + (dm ? 1 : 0),
      rows: {
        tokens: tokens.length,
        effects: effects.length,
        annotations: annotations.length,
        chatMessages: recentChatMessages.length,
        handouts: handouts.length,
        mapImages: mapImageRows.length,
      },
    };
  }
  return projectedState;
}

function stateDeltaOptions(request: Request) {
  const url = new URL(request.url);
  const wantsDelta = request.headers.get(DELTA_STATE_HEADER) === "1" || url.searchParams.get("delta") === "1";
  const knownDigests: StateSectionDigests = wantsDelta
    ? parseSectionDigestsHeader(request.headers.get(STATE_DIGESTS_HEADER))
    : {};
  const rawKnownVersion = request.headers.get(KNOWN_VERSION_HEADER);
  const knownVersion = rawKnownVersion !== null && /^\d+$/.test(rawKnownVersion) ? Number(rawKnownVersion) : null;
  return { wantsDelta, knownDigests, knownVersion };
}

async function handleStateRead(
  request: Request,
  env: Env,
  code: string,
  telemetry: ApiRequestTelemetry,
  poll: boolean,
): Promise<Response> {
  const now = Date.now();
  const session = poll
    ? await encounterSessionWithPreviews(request, env, code, now)
    : { ...(await encounterSession(request, env, code)), rawPreviews: [] as RawLivePreviewRow[] };
  const { encounter, participant: viewer, rawPreviews } = session;
  if (!encounter) return json({ error: "Encounter not found." }, { status: 404 });
  if (!viewer) return json({ error: "Participant session is required." }, { status: 401 });
  const rateLimited = await enforceRateLimit(
    request, env,
    `${poll ? "state-poll" : "state"}:${encounter.id}:session`,
    poll ? RATE_LIMIT_POLICIES.livePoll : RATE_LIMIT_POLICIES.authenticatedProjection,
    viewer.id, poll,
  );
  if (rateLimited) return rateLimited;
  const url = new URL(request.url);
  const visiblePreviews = poll
    ? await filterLivePreviewsForViewer(env, encounter.id, viewer, encounter.version, rawPreviews)
    : [];
  const previewHash = poll ? previewSetFingerprint(visiblePreviews) : "";
  // Version equality is authoritative: avoid loading tokens, effects, map
  // packages, chat, and dynamic sight polygons for an unchanged idle poll.
  const since = poll ? Number(url.searchParams.get("since")) : null;
  if (poll && encounter.version === (Number.isFinite(since) ? since : 0)) {
    const clientPreviewHash = url.searchParams.get("previewHash") ?? "";
    if (previewHash !== clientPreviewHash) {
      return json({
        kind: "previews",
        version: encounter.version,
        previews: visiblePreviews,
        previewHash,
      });
    }
    return new Response(null, {
      status: 204,
      headers: { "cache-control": "no-store" },
    });
  }
  const { wantsDelta, knownDigests } = stateDeltaOptions(request);
  const state = await encounterState(env, code, viewer, telemetry);
  if (!state) return json({ error: "Encounter not found." }, { status: 404 });
  if (wantsDelta) {
    return json(buildEncounterStateDelta(state, knownDigests, poll ? visiblePreviews : undefined));
  }
  return json(state);
}

async function canControlToken(
  env: Env,
  encounterId: string,
  token: TokenRow,
  participant: ParticipantRow,
): Promise<boolean> {
  if (participant.role === "dm") return true;
  if (token.kind === SPELL_EFFECT_KIND && token.is_hidden) return false;
  let current: Pick<TokenRow, "id" | "summoner_token_id" | "campaign_character_id"> = token;
  const visited = new Set<string>();
  while (current.summoner_token_id && !visited.has(current.id)) {
    visited.add(current.id);
    const summoner = await env.DB.prepare(
      `SELECT id, summoner_token_id, campaign_character_id FROM tokens WHERE id = ? AND encounter_id = ?`,
    )
      .bind(current.summoner_token_id, encounterId)
      .first<typeof current>();
    if (!summoner) return false;
    current = summoner;
  }
  if (!current.campaign_character_id) return false;
  const controller = await env.DB.prepare(
    `SELECT cm.identity_id, i.display_name
     FROM campaign_characters cc
     JOIN campaign_memberships cm ON cm.id = cc.controller_membership_id
     JOIN identities i ON i.id = cm.identity_id
     WHERE cc.id = ? AND cc.campaign_id = (
       SELECT campaign_id FROM encounters WHERE id = ?
     ) LIMIT 1`,
  ).bind(current.campaign_character_id, encounterId).first<{ identity_id: string; display_name: string }>();
  if (!controller) return false;
  return identityControlsToken(participant, {
    identityId: controller.identity_id,
    name: controller.display_name,
  });
}

async function handleCommand(
  httpRequest: Request,
  env: Env,
  code: string,
  encounter: EncounterRow,
  participant: ParticipantRow,
  body: Record<string, unknown>,
  now: number,
  telemetry: ApiRequestTelemetry,
): Promise<Response> {
  const parsed = parseCommandRequest(body);
  if (!parsed.ok) return json({ error: parsed.error }, { status: 400 });
  const request = parsed.request;
  const { wantsDelta, knownDigests } = stateDeltaOptions(httpRequest);
  const unitOfWork = createD1MutationUnitOfWork(env.DB);
  const mutationDb = unitOfWork.database;
  const scenarioMapRepository = createD1ScenarioMapRepository(mutationDb);
  const needsActiveMap = COMMANDS_REQUIRING_ACTIVE_MAP.has(request.command);
  const activeMapImage = needsActiveMap && encounter.active_map_image_id
    ? await scenarioMapRepository.findMapImage(encounter.active_map_image_id)
    : null;
  const activeMapSetup = activeMapImage && encounter.active_map_setup_json
    ? parseStoredMapSetup(encounter.active_map_setup_json, activeMapImage.gridWidth, activeMapImage.gridHeight)
    : null;
  const activeMapPackage = activeMapImage && activeMapSetup
    ? hydrateMapPackage(activeMapImage, activeMapSetup)
    : needsActiveMap
      ? readMapPackage(encounter.map_package_json)
      : null;
  const state = () => encounterState(env, code, participant, telemetry);
  const commandEncounter = {
    id: encounter.id,
    campaignId: encounter.campaign_id,
    code: encounter.code,
    name: encounter.name,
    version: encounter.version,
    status: encounter.status,
    activeMapImageId: encounter.active_map_image_id,
    activeMapSetupJson: encounter.active_map_setup_json,
    activeMapPackageJson: activeMapPackage ? JSON.stringify(activeMapPackage) : null,
    draftMapImageId: encounter.draft_map_image_id,
    draftMapSetupJson: encounter.draft_map_setup_json,
    gridWidth: encounter.grid_width,
    gridHeight: encounter.grid_height,
    currentRound: encounter.current_round,
    activeInitiativeOrder: encounter.active_initiative_order,
    strictMovement: Boolean(encounter.strict_movement),
    updatedAt: encounter.updated_at,
  };
  const commandParticipant = {
    id: participant.id,
    name: participant.name,
    role: participant.role,
    identityId: participant.identity_id ?? null,
    authenticatedActorIdentityId: participant.authenticated_actor_identity_id ?? participant.identity_id ?? null,
    campaignMembershipId: participant.campaign_membership_id ?? null,
  };
  const commandServices = {
    createId: () => crypto.randomUUID(),
    loadState: state,
    commit: (actionType: string | null, payload: Record<string, unknown> = {}, actionId: string | null = null) =>
      unitOfWork.commit({
        encounterId: encounter.id,
        expectedVersion: encounter.version,
        participantId: actionType ? participant.id : null,
        actionType,
        actionPayload: payload,
        actionId,
        now,
      }),
    commitFor: (input: {
      encounterId: string;
      expectedVersion?: number | null;
      participantId: string | null;
      actionType: string | null;
      payload?: Record<string, unknown>;
      bumpVersion?: boolean;
    }) => unitOfWork.commit({
      encounterId: input.encounterId,
      expectedVersion: input.expectedVersion,
      participantId: input.participantId,
      actionType: input.actionType,
      actionPayload: input.payload,
      bumpVersion: input.bumpVersion,
      now,
    }),
  };
  const baseContext = <Name extends CommandName>(payload: CommandPayload<Name>) =>
    ({ encounter: commandEncounter, participant: commandParticipant, payload, now, services: commandServices });
  const chatHandoutContext = <Name extends "send-chat-message" | "delete-handout">(
    payload: CommandPayload<Name>,
  ): ChatHandoutCommandContext<Name> => ({
    ...baseContext(payload),
    repository: createD1ChatHandoutRepository(mutationDb),
    objectStorage: createR2HandoutObjectStorage(env.MAP_ASSETS, env.DB),
  });
  const annotationFogContext = <Name extends
    "set-strict-movement" | "set-fog-mode" | "set-vision-door-open" |
    "update-shared-fog" | "add-annotation" | "clear-annotations" | "remove-annotation"
  >(payload: CommandPayload<Name>): AnnotationFogCommandContext<Name> => ({
    ...baseContext(payload),
    repository: createD1AnnotationFogRepository(mutationDb),
  });
  const scenarioMapContext = <Name extends
    "rename-scenario" | "create-scenario" | "save-map-draft" |
    "discard-map-draft" | "apply-map-draft" | "configure-encounter"
  >(payload: CommandPayload<Name>): ScenarioMapCommandContext<Name> => ({
    ...baseContext(payload),
    repository: scenarioMapRepository,
    loadScenarioState: async (scenarioCode, participantId) =>
      encounterState(env, scenarioCode, {
        id: participantId,
        name: participant.name,
        role: "dm",
        identity_id: participant.identity_id,
        campaign_membership_id: participant.campaign_membership_id,
      }, telemetry),
    cancelPendingDamageProposals: () => createD1CombatRollRepository(mutationDb)
      .cancelPendingProposals(encounter.id, participant.id, now),
  });
  type InitiativeCommandName =
    | "set-initiative" | "set-initiative-group" | "start-combat"
    | "end-turn" | "advance-turn" | "correct-turn";
  const initiativeCombatContext = <Name extends InitiativeCommandName>(
    payload: CommandPayload<Name>,
  ): InitiativeCombatCommandContext<Name> => ({
    ...baseContext(payload),
    repository: createD1InitiativeCombatRepository(mutationDb),
    canControl: (token) => canControlToken(env, encounter.id, token, participant),
    cancelPendingDamageProposals: () => createD1CombatRollRepository(mutationDb)
      .cancelPendingProposals(encounter.id, participant.id, now),
  });
  const tokenEffectContext = <Name extends
    "create-spell-effect" | "create-token" | "resize-spell-effect" | "update-token" |
    "apply-hp" | "set-temporary-hp" | "add-effect" | "remove-effect" | "delete-token"
  >(payload: CommandPayload<Name>): TokenEffectCommandContext<Name> => ({
    ...baseContext(payload),
    repository: createD1TokenEffectRepository(mutationDb),
    canControl: (token) => canControlToken(env, encounter.id, token, participant),
    isAllowedArt: (value) => isAllowedTokenArt(env, value),
    isCatalogCreature: async (id, artAsset) => Boolean(await env.DB.prepare(
      "SELECT 1 AS found FROM creature_catalog WHERE id = ? AND token_asset = ? AND is_active = 1 LIMIT 1",
    ).bind(id, canonicalCatalogTokenAsset(artAsset)).first()),
  });
  const historyContext = <Name extends "undo" | "redo">(
    payload: CommandPayload<Name>,
  ): HistoryCommandContext<Name> => ({
    ...baseContext(payload),
    repository: createD1HistoryRepository(mutationDb),
    tokenRepository: createD1TokenEffectRepository(mutationDb),
    annotationRepository: createD1AnnotationFogRepository(mutationDb),
    initiativeRepository: createD1InitiativeCombatRepository(mutationDb),
    canControl: (token) => canControlToken(env, encounter.id, token, participant),
  });
  const combatRollContext = async <Name extends
    "save-combat-action" | "delete-combat-action" | "roll-attack" | "release-attack-outcome" | "roll-damage" | "adjudicate-damage"
  >(payload: CommandPayload<Name>): Promise<CombatRollCommandContext<Name>> => ({
    ...baseContext(payload),
    repository: createD1CombatRollRepository(mutationDb),
    canControl: (token) => canControlToken(env, encounter.id, token, participant),
    rollDie: secureRollDie,
  });
  let outcome: CommandOutcome;
  try {
    switch (request.command) {
    case "journal":
      outcome = await journalCommand(baseContext<"journal">(request.payload), mutationDb, () => secureRollDie(20));
      break;
    case "send-chat-message":
      outcome = await sendChatMessage({
        ...chatHandoutContext<"send-chat-message">(request.payload),
        table: await readTable(env.DB, encounter.campaign_id),
      });
      break;
    case "delete-handout": outcome = await deleteHandout(chatHandoutContext(request.payload)); break;
    case "undo": outcome = await undo(historyContext(request.payload)); break;
    case "redo": outcome = await redo(historyContext(request.payload)); break;
    case "rename-scenario": outcome = await renameScenario(scenarioMapContext(request.payload)); break;
    case "create-scenario": outcome = await createScenario(scenarioMapContext(request.payload)); break;
    case "save-map-draft": outcome = await saveMapDraft(scenarioMapContext(request.payload)); break;
    case "discard-map-draft": outcome = await discardMapDraft(scenarioMapContext(request.payload)); break;
    case "apply-map-draft": outcome = await applyMapDraft(scenarioMapContext(request.payload)); break;
    case "configure-encounter": outcome = await configureEncounter(scenarioMapContext(request.payload)); break;
    case "set-initiative": outcome = await setInitiative(initiativeCombatContext(request.payload)); break;
    case "set-initiative-group": outcome = await setInitiativeGroup(initiativeCombatContext(request.payload)); break;
    case "start-combat": outcome = await startCombat(initiativeCombatContext(request.payload)); break;
    case "end-turn": outcome = await advanceTurn(initiativeCombatContext<"end-turn">(request.payload), false); break;
    case "advance-turn": outcome = await advanceTurn(initiativeCombatContext<"advance-turn">(request.payload), true); break;
    case "correct-turn": outcome = await correctTurn(initiativeCombatContext(request.payload)); break;
    case "link-beyond20": outcome = await linkBeyond20({ ...baseContext<"link-beyond20">(request.payload), links: createD1Beyond20Repository(mutationDb), tokens: createD1TokenEffectRepository(mutationDb) }); break;
    case "sync-beyond20-hp": outcome = await syncBeyond20Hp({ ...baseContext<"sync-beyond20-hp">(request.payload), links: createD1Beyond20Repository(mutationDb), tokens: createD1TokenEffectRepository(mutationDb) }); break;
    case "create-spell-effect": outcome = await createSpellEffect(tokenEffectContext(request.payload)); break;
    case "create-token": outcome = await createToken(tokenEffectContext(request.payload)); break;
    case "resize-spell-effect": outcome = await resizeSpellEffect(tokenEffectContext(request.payload)); break;
    case "update-token": outcome = await updateToken(tokenEffectContext(request.payload)); break;
    case "apply-hp": outcome = await applyHp(tokenEffectContext(request.payload)); break;
    case "set-temporary-hp": outcome = await setTemporaryHp(tokenEffectContext(request.payload)); break;
    case "save-combat-action": outcome = await saveCombatAction(await combatRollContext(request.payload)); break;
    case "delete-combat-action": outcome = await deleteCombatAction(await combatRollContext(request.payload)); break;
    case "roll-attack": outcome = await rollAttack(await combatRollContext(request.payload)); break;
    case "release-attack-outcome": outcome = await releaseAttackOutcome(await combatRollContext(request.payload)); break;
    case "roll-damage": outcome = await rollDamage(await combatRollContext(request.payload)); break;
    case "adjudicate-damage": outcome = await adjudicateDamage(await combatRollContext(request.payload)); break;
    case "add-effect": outcome = await addEffect(tokenEffectContext(request.payload)); break;
    case "remove-effect": outcome = await removeEffect(tokenEffectContext(request.payload)); break;
    case "delete-token": outcome = await deleteToken(tokenEffectContext(request.payload)); break;
    case "set-strict-movement": outcome = await setStrictMovement(annotationFogContext(request.payload)); break;
    case "set-fog-mode": outcome = await setFogMode(annotationFogContext(request.payload)); break;
    case "set-vision-door-open": outcome = await setVisionDoorOpen(annotationFogContext(request.payload)); break;
    case "update-shared-fog": outcome = await updateSharedFog(annotationFogContext(request.payload)); break;
    case "add-annotation": outcome = await addAnnotation(annotationFogContext(request.payload)); break;
    case "clear-annotations": outcome = await clearAnnotations(annotationFogContext(request.payload)); break;
      case "remove-annotation": outcome = await removeAnnotation(annotationFogContext(request.payload)); break;
    }
  } catch (error) {
    if (error instanceof MutationConflictError) {
      const conflictState = await state();
      return json({
        error: error.message,
        code: "shared_state_conflict",
        state: wantsDelta && conflictState
          ? buildEncounterStateDelta(conflictState, knownDigests)
          : conflictState,
      }, { status: 409 });
    }
    throw error;
  }
  if (wantsDelta && outcome.payload && typeof outcome.payload === "object" && "state" in outcome.payload && outcome.payload.state) {
    const { state: fullState, ...rest } = outcome.payload as { state: EncounterState } & Record<string, unknown>;
    return json(
      { ...rest, state: buildEncounterStateDelta(fullState, knownDigests) },
      { status: outcome.status ?? 200 },
    );
  }
  return commandOutcomeResponse(outcome);
}

function activeFogModeFromEncounter(encounter: EncounterRow): "off" | "shared" | "dynamic" {
  const setup = encounter.active_map_setup_json
    ? parseStoredMapSetup(encounter.active_map_setup_json, encounter.grid_width, encounter.grid_height)
    : readMapPackage(encounter.map_package_json);
  return setup?.fog?.mode ?? readMapPackage(encounter.map_package_json)?.fog.mode ?? "off";
}

function scheduleParticipantTouch(env: Env, ctx: WorkerExecutionContext, participant: ParticipantRow, now: number) {
  if (participant.last_seen_at && now - participant.last_seen_at < PARTICIPANT_TOUCH_INTERVAL_MS) return;
  const touch = env.DB.prepare("UPDATE participants SET last_seen_at = ? WHERE id = ?")
    .bind(now, participant.id)
    .run()
    .catch(() => undefined);
  ctx?.waitUntil?.(touch);
}

async function handleApi(
  request: Request,
  env: Env,
  ctx: WorkerExecutionContext,
  code: string,
  action: string,
  telemetry: ApiRequestTelemetry,
): Promise<Response> {
  await ensureSchema(env);
  const expectedMethod = action === "state" || action === "events" ? "GET" : "POST";
  if (request.method !== expectedMethod) {
    return methodNotAllowed(expectedMethod);
  }

  if (action === "state" || action === "events") {
    return handleStateRead(request, env, code, telemetry, action === "events");
  }

  const body = await readBoundedJsonObject(request, API_JSON_BODY_MAX_BYTES);
  const now = Date.now();

  if (action === "join") {
    const encounter = await findEncounter(env, code);
    if (!encounter) return json({ error: "Encounter not found." }, { status: 404 });
    const rateLimited = await enforceRateLimit(request, env, `encounter-join:${encounter.id}`, RATE_LIMIT_POLICIES.join);
    if (rateLimited) return rateLimited;
    const authenticated = await authenticatedIdentity(request, env);
    if (!authenticated) return json({ error: "Sign in before entering an encounter." }, { status: 401 });
    const requestedCampaignId = cleanId(body.campaignId);
    if (requestedCampaignId && requestedCampaignId !== encounter.campaign_id) {
      return json({ error: "That encounter is not part of the selected campaign." }, { status: 403 });
    }
    const membership = await env.DB.prepare(
      `SELECT cm.id AS membership_id, cm.identity_id, cm.role, i.display_name
       FROM campaign_memberships cm
       JOIN identities i ON i.id = cm.identity_id
       WHERE cm.campaign_id = ? AND cm.identity_id = ? LIMIT 1`,
    ).bind(encounter.campaign_id, authenticated.id).first<{
      membership_id: string; identity_id: string; role: "dm" | "player"; display_name: string;
    }>();
    if (!membership) return json({ error: "You do not have access to this campaign." }, { status: 403 });
    const participantName = membership.display_name;
    const participantRole = membership.role;

    const participantId = crypto.randomUUID();
    const sessionSecret = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare(
        `DELETE FROM participants
         WHERE encounter_id = ?
           AND id NOT IN (
             SELECT id FROM participants WHERE encounter_id = ?
             ORDER BY last_seen_at DESC, joined_at DESC, id DESC LIMIT ?
           )`,
      ).bind(encounter.id, encounter.id, MAX_PARTICIPANTS_PER_ENCOUNTER - 1),
      env.DB.prepare(
        `INSERT INTO participants
        (id, encounter_id, identity_id, authenticated_actor_identity_id, campaign_membership_id, name, role, session_secret, joined_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        participantId,
        encounter.id,
        membership.identity_id,
        membership.identity_id,
        membership.membership_id,
        participantName,
        participantRole,
        sessionSecret,
        now,
        now,
      ),
      env.DB.prepare(
        `DELETE FROM actions
         WHERE encounter_id = ?
           AND (SELECT COUNT(*) FROM actions WHERE encounter_id = ?) >= ?
           AND id NOT IN (
             SELECT id FROM actions WHERE encounter_id = ?
             ORDER BY created_at DESC, id DESC LIMIT ?
           )`,
      ).bind(encounter.id, encounter.id, MAX_ACTIONS_PER_ENCOUNTER, encounter.id, MAX_ACTIONS_PER_ENCOUNTER - 1),
      env.DB.prepare(
        `INSERT INTO actions
         (id, encounter_id, participant_id, action_type, payload_json, created_at)
         VALUES (?, ?, ?, 'participant_joined', ?, ?)`,
      ).bind(
        crypto.randomUUID(),
        encounter.id,
        participantId,
        JSON.stringify({ name: participantName, role: participantRole }),
        now,
      ),
    ]);
    const joinedParticipant: ParticipantRow = {
      id: participantId,
      name: participantName,
      role: participantRole,
      identity_id: membership.identity_id,
      campaign_membership_id: membership.membership_id,
    };
    return json({
      participantId,
      sessionSecret,
      role: participantRole,
      participantName,
      state: await encounterState(env, code, joinedParticipant, telemetry),
    });
  }

  const participantId = cleanId(body.participantId);
  const sessionSecret = cleanId(body.sessionSecret);
  if (!participantId || !sessionSecret) {
    return json({ error: "Participant session is required." }, { status: 401 });
  }
  const requestPolicy = action === "preview"
    ? RATE_LIMIT_POLICIES.livePreview
    : action === "move"
      ? RATE_LIMIT_POLICIES.tokenMove
      : RATE_LIMIT_POLICIES.encounterWrite;
  const rateLimited = await enforceRateLimit(request, env, `encounter-${action}:${code}`, requestPolicy, participantId, action === "preview");
  if (rateLimited) return rateLimited;

  const tokenId = cleanId(body.tokenId);
  const needsTokenLookup = (action === "move" || (action === "preview" && !body.clear)) && Boolean(tokenId);
  const batchStatements = [
    env.DB.prepare(
      `SELECT id, campaign_id, code, name, dm_briefing, version, status, map_asset, map_package_json,
              active_map_preset_id, active_map_image_id, active_map_setup_json,
              draft_map_image_id, draft_map_setup_json, draft_updated_at,
              grid_width, grid_height, current_round,
              active_initiative_order, strict_movement, updated_at
       FROM encounters WHERE code = ?
         AND NOT EXISTS (SELECT 1 FROM campaigns c WHERE c.id = encounters.campaign_id AND c.deleted_at IS NOT NULL)`,
    ).bind(code),
    env.DB.prepare(
      `SELECT p.id, p.name, p.role, p.identity_id, p.authenticated_actor_identity_id, p.qa_persona,
              p.campaign_membership_id, p.last_seen_at
       FROM participants p
       JOIN encounters e ON e.id = p.encounter_id
       WHERE e.code = ? AND p.id = ? AND p.session_secret = ?
         AND (p.qa_persona IS NULL OR p.last_seen_at > ?)`,
    ).bind(code, participantId, sessionSecret, now - QA_SESSION_TTL_MS),
    ...(needsTokenLookup ? [
      env.DB.prepare(
        action === "preview"
          ? `SELECT ${TOKEN_COLUMNS}, EXISTS(
              SELECT 1 FROM encounter_live_previews lp
              WHERE lp.encounter_id = tokens.encounter_id AND lp.expires_at <= ?
            ) AS has_expired FROM tokens
            WHERE id = ? AND encounter_id = (SELECT id FROM encounters WHERE code = ?)`
          : `SELECT spell_cone_json, ${TOKEN_COLUMNS} FROM tokens
            WHERE id = ? AND encounter_id = (SELECT id FROM encounters WHERE code = ?)`,
      ).bind(...(action === "preview" ? [now] : []), tokenId, code),
    ] : []),
  ];
  const batchResults = await env.DB.batch(batchStatements);
  const encounter = (batchResults[0].results[0] ?? null) as EncounterRow | null;
  if (!encounter) return json({ error: "Encounter not found." }, { status: 404 });
  const participant = (batchResults[1].results[0] ?? null) as ParticipantRow | null;
  if (!participant) return json({ error: "Participant session is invalid." }, { status: 401 });
  scheduleParticipantTouch(env, ctx, participant, now);

  if (action === "heartbeat") {
    return json({ present: true });
  }

  if (action === "preview") {
    if (body.clear === true) {
      if (tokenId) {
        await env.DB.prepare(
          "DELETE FROM encounter_live_previews WHERE encounter_id = ? AND token_id = ? AND participant_id = ?",
        ).bind(encounter.id, tokenId, participant.id).run();
      } else {
        await env.DB.prepare(
          "DELETE FROM encounter_live_previews WHERE encounter_id = ? AND participant_id = ?",
        ).bind(encounter.id, participant.id).run();
      }
      return json({ cleared: true });
    }
    const previewToken = (batchResults[2]?.results[0] ?? null) as (TokenRow & { has_expired: number }) | null;
    if (!previewToken || (previewToken.kind === SPELL_EFFECT_KIND && previewToken.is_hidden && participant.role !== "dm")) {
      return json({ error: "Token not found." }, { status: 404 });
    }
    const strictMovement = previewToken.kind === SPELL_EFFECT_KIND || Boolean(encounter.strict_movement);
    const controlledByViewer = participant.role === "dm" || !strictMovement || await canControlToken(env, encounter.id, previewToken, participant);
    const policyDenial = movementPolicyDenial({
      strictMovement,
      participantRole: participant.role,
      controlledByViewer,
      encounterStatus: encounter.status,
    });
    if (policyDenial) return json({ error: policyDenial.error }, { status: policyDenial.status });
    const validated = validateLivePreviewInput(body, encounter.grid_width, encounter.grid_height);
    if (!validated) return json({ error: "Invalid preview geometry." }, { status: 400 });
    await env.DB.batch([
      ...(previewToken.has_expired ? [env.DB.prepare(
        "DELETE FROM encounter_live_previews WHERE encounter_id = ? AND expires_at <= ?",
      ).bind(encounter.id, now)] : []),
      env.DB.prepare(
        `INSERT INTO encounter_live_previews
         (encounter_id, token_id, participant_id, participant_name, x, y, altitude,
          spell_cone_direction, spell_cone_range, spell_cone_angle, spell_area_size,
          updated_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(encounter_id, token_id) DO UPDATE SET
           participant_id = excluded.participant_id,
           participant_name = excluded.participant_name,
           x = excluded.x,
           y = excluded.y,
           altitude = excluded.altitude,
           spell_cone_direction = excluded.spell_cone_direction,
           spell_cone_range = excluded.spell_cone_range,
           spell_cone_angle = excluded.spell_cone_angle,
           spell_area_size = excluded.spell_area_size,
           updated_at = excluded.updated_at,
           expires_at = excluded.expires_at`,
      ).bind(
        encounter.id,
        validated.tokenId,
        participant.id,
        participant.name,
        validated.x,
        validated.y,
        validated.altitude,
        validated.spellConeDirection ?? null,
        validated.spellConeRange ?? null,
        validated.spellConeAngle ?? null,
        validated.spellAreaSize ?? null,
        now,
        now + LIVE_PREVIEW_TTL_MS,
      ),
    ]);
    return json({ ok: true });
  }

  if (action === "command") {
    return handleCommand(request, env, code, encounter, participant, body, now, telemetry);
  }

  if (!tokenId) {
    return json({ error: "Token is required." }, { status: 400 });
  }
  const token = (batchResults[2]?.results[0] ?? null) as TokenRow | null;
  if (!token || (token.kind === SPELL_EFFECT_KIND && token.is_hidden && participant.role !== "dm")) {
    return json({ error: "Token not found." }, { status: 404 });
  }

  if (action === "move") {
    const strictMovement = token.kind === SPELL_EFFECT_KIND || Boolean(encounter.strict_movement);
    const controlledByViewer = participant.role === "dm" || !strictMovement || await canControlToken(env, encounter.id, token, participant);
    const policyDenial = movementPolicyDenial({
      strictMovement,
      participantRole: participant.role,
      controlledByViewer,
      encounterStatus: encounter.status,
    });
    if (policyDenial) {
      return json(
        { error: policyDenial.error, state: await encounterState(env, code, participant, telemetry) },
        { status: policyDenial.status },
      );
    }
    const requestedX = Number(body.x);
    const requestedY = Number(body.y);
    const requestedAltitude = normalizeAltitude(body.altitude ?? token.altitude);
    if (
      !Number.isFinite(requestedX) ||
      !Number.isFinite(requestedY) ||
      requestedX < 0 ||
      requestedY < 0 ||
      requestedX > encounter.grid_width ||
      requestedY > encounter.grid_height
    ) {
      return json({ error: "Destination is outside the map." }, { status: 400 });
    }
    const isSpellEffect = token.kind === SPELL_EFFECT_KIND;
    const previous = { x: token.x, y: token.y };
    const previousMovementOrigin = token.movement_origin_x === null || token.movement_origin_x === undefined || token.movement_origin_y === null || token.movement_origin_y === undefined
      ? null
      : { x: token.movement_origin_x, y: token.movement_origin_y };
    const move = transitionTokenMove({
      previous,
      destination: { x: requestedX, y: requestedY },
      previousMovementOrigin,
      previousMovementUsed: token.movement_used,
      size: token.size,
      grid: { width: encounter.grid_width, height: encounter.grid_height, feetPerCell: 5 },
      speed: token.speed,
      encounterStatus: encounter.status,
      isSpellEffect,
    });
    const { position: { x, y }, movementOrigin, distance, movementUsed, overBudget } = move;
    const unitOfWork = createD1MutationUnitOfWork(env.DB);
    const result = await unitOfWork.database.prepare(
      `UPDATE tokens
       SET x = ?, y = ?, altitude = ?, movement_used = ?, movement_origin_x = ?, movement_origin_y = ?, updated_at = ?
       WHERE id = ? AND encounter_id = ?`,
    )
      .bind(x, y, requestedAltitude, movementUsed, movementOrigin?.x ?? null, movementOrigin?.y ?? null, now, tokenId, encounter.id)
      .run();
    if ((result.meta.changes ?? 0) !== 1) {
      return json(
        { error: "The token could not be moved.", state: await encounterState(env, code, participant, telemetry) },
        { status: 409 },
      );
    }
    try {
      await unitOfWork.commit({
        encounterId: encounter.id,
        expectedVersion: encounter.version,
        participantId,
        actionType: "token_moved",
        actionPayload: {
          tokenId,
          from: previous,
          to: { x, y },
          previousAltitude: token.altitude,
          altitude: requestedAltitude,
          distance,
          previousMovementUsed: token.movement_used,
          previousMovementOrigin,
          movementOrigin,
          movementUsed,
          overBudget,
        },
        now,
      });
    } catch (error) {
      if (error instanceof MutationConflictError) {
        return json({
          error: error.message,
          code: "shared_state_conflict",
          state: await encounterState(env, code, participant, telemetry),
        }, { status: 409 });
      }
      throw error;
    }
    const { wantsDelta, knownDigests, knownVersion } = stateDeltaOptions(request);
    if (wantsDelta && knownVersion === encounter.version && (participant.role === "dm" || activeFogModeFromEncounter(encounter) === "off")) {
      const projectionStartedAt = performance.now();
      const historyRows = (await participantActions(env.DB, encounter.id, participant.id).all()).results ?? [];
      const availableHistory = historyStacks(historyRows as import("./types.ts").ActionRow[]);
      telemetry.projection = {
        durationMs: Math.max(0, performance.now() - projectionStartedAt),
        collectionReads: 1,
        rows: { tokens: 1, effects: 0, annotations: 0, chatMessages: 0, handouts: 0, mapImages: 0 },
      };
      const cone = token.kind === SPELL_EFFECT_KIND && token.art_asset === SPELL_CONE_ART
        ? readSpellCone(token.spell_cone_json)
        : null;
      const tokenPatch = {
        id: tokenId,
        x,
        y,
        altitude: requestedAltitude,
        movementUsed,
        movementOrigin,
      };
      return json({
        moved: true,
        distance,
        movementUsed,
        overBudget,
        state: {
          kind: "delta",
          encounter: {
            code: encounter.code,
            name: encounter.name,
            version: encounter.version + 1,
            status: encounter.status,
            draftUpdatedAt: participant.role === "dm" ? encounter.draft_updated_at : null,
            currentRound: encounter.current_round,
            activeInitiativeOrder: encounter.active_initiative_order,
            strictMovement: Boolean(encounter.strict_movement),
            updatedAt: now,
          },
          undo: {
            available: availableHistory.undo.length,
            redoAvailable: availableHistory.redo.length,
            lastAction: availableHistory.undo[0]?.action_type ?? null,
            nextRedoAction: availableHistory.redo[0]?.action_type ?? null,
          },
          tokenPatch,
          tokens: [{
            ...tokenPatch,
            ...(cone ? { spellCone: { rangeFeet: cone.rangeFeet, angleDegrees: cone.angleDegrees, directionDegrees: cone.directionDegrees } } : {}),
          }],
          digests: knownDigests,
        },
      });
    }
    const nextState = await encounterState(env, code, participant, telemetry);
    if (wantsDelta && nextState) {
      return json({
        moved: true,
        distance,
        movementUsed,
        overBudget,
        state: buildEncounterStateDelta(nextState, knownDigests),
      });
    }
    return json({ moved: true, distance, movementUsed, overBudget, state: nextState });
  }

  return json({ error: "Method not allowed." }, { status: 405 });
}

const worker = {
  async fetch(request: Request, env: Env, ctx: WorkerExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    const authMatch = url.pathname.match(AUTH_ROUTE);
    if (authMatch) {
      try {
        await ensureSchema(env);
        const route = authMatch[1];
        const policy = route === "session" || route === "archive/check"
          ? RATE_LIMIT_POLICIES.authRead
          : route === "google/start" || route === "archive/start"
            ? RATE_LIMIT_POLICIES.authStart
            : route === "google/callback"
              ? RATE_LIMIT_POLICIES.authCallback
              : RATE_LIMIT_POLICIES.authWrite;
        const rateLimited = await enforceRateLimit(request, env, `auth:${route}`, policy);
        if (rateLimited) return rateLimited;
        if (route.startsWith("archive/")) return await archiveAuth(request, env, route.slice(8));
        return await handleAuthRequest(request, env, route);
      } catch (error) {
        return apiFailure(error, "Authentication API error", "Authentication is temporarily unavailable.");
      }
    }

    if (url.pathname.startsWith("/api/scenario-provisioning/")) {
      ctx.waitUntil(reconcileStorageLifecycle(env.DB, env.MAP_ASSETS).catch(() => undefined));
      return handleScenarioProvisioningApi(request, env);
    }

    if (url.pathname === "/api/admin/creature-png-retirement") {
      return handleCreaturePngRetirement(request, env);
    }
    const productionBackupMatch = url.pathname.match(PRODUCTION_BACKUP_ROUTE);
    if (productionBackupMatch) {
      try {
        if (productionBackupMatch[1] === "d1") return await handleProductionD1Backup(request, env);
        return await handleProductionR2Backup(request, env, productionBackupMatch[1] === "r2/object");
      } catch (error) {
        console.error("Production backup API error", error);
        return json({ error: "The production backup could not be read." }, { status: 500 });
      }
    }

    if (url.pathname === "/api/creatures") {
      try {
        return await handleCreatureCatalog(request, env);
      } catch (error) {
        return apiFailure(error, "Creature catalog API error", "The creature catalog is temporarily unavailable.");
      }
    }

    if (url.pathname === "/api/encounters") {
      try {
        return await handleEncounterList(request, env);
      } catch (error) {
        return apiFailure(error, "Encounter list API error", "The scenario list is temporarily unavailable.");
      }
    }

    if (url.pathname === "/api/campaigns") {
      try {
        await ensureSchema(env);
        const identity = await authenticatedIdentity(request, env);
        if (!identity) return json({ error: "Sign in to access campaigns." }, { status: 401 });
        const policy = request.method === "GET" ? RATE_LIMIT_POLICIES.authRead : RATE_LIMIT_POLICIES.campaignWrite;
        const rateLimited = await enforceRateLimit(request, env, "campaigns", policy, identity.id);
        if (rateLimited) return rateLimited;
        if (request.method === "GET") {
          ctx.waitUntil(purgeExpiredCampaign(env.DB, Date.now())
            .then(() => reconcileStorageLifecycle(env.DB, env.MAP_ASSETS))
            .catch(() => console.error("Campaign trash cleanup failed. It will retry on the next campaign list request.")));
        }
        return await handleCampaignCollection(request, env, identity);
      } catch (error) {
        return apiFailure(error, "Campaign list API error", "The campaign list is temporarily unavailable.");
      }
    }

    if (url.pathname === "/api/qa/session" || url.pathname === "/api/qa/reset") {
      try {
        await ensureSchema(env);
        const identity = await authenticatedIdentity(request, env);
        if (!identity) return json({ error: "Sign in to use QA sessions." }, { status: 401 });
        const rateLimited = await enforceRateLimit(request, env, `combat-qa:${url.pathname}`, RATE_LIMIT_POLICIES.campaignWrite, identity.id);
        if (rateLimited) return rateLimited;
        return url.pathname.endsWith("/reset")
          ? await resetQaFixture(request, env, identity)
          : await handleQaSession(request, env, identity, (participant) =>
              encounterState(env, "COMBAT-ROLLING-QA", participant));
      } catch (error) {
        if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
          console.error(JSON.stringify({
            event: "combat_qa_session_debug",
            errorType: error instanceof Error ? error.name : typeof error,
            errorMessage: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500),
          }));
        }
        return apiFailure(error, "Interaction QA session error", "The interaction QA session could not be prepared.");
      }
    }

    const campaignResourceMatch = url.pathname.match(CAMPAIGN_RESOURCE_ROUTE);
    if (campaignResourceMatch) {
      try {
        await ensureSchema(env);
        const identity = await authenticatedIdentity(request, env);
        if (!identity) return json({ error: "Sign in to manage campaigns." }, { status: 401 });
        const rateLimited = await enforceRateLimit(request, env, "campaign-management", RATE_LIMIT_POLICIES.campaignWrite, identity.id);
        if (rateLimited) return rateLimited;
        return await handleCampaignResource(
          request,
          env,
          identity,
          campaignResourceMatch[1],
          campaignResourceMatch[2] === "restore" || campaignResourceMatch[2] === "hero" || campaignResourceMatch[2] === "members" || campaignResourceMatch[2] === "encounters" || campaignResourceMatch[2] === "actions" || campaignResourceMatch[2] === "email-delegation"
            ? campaignResourceMatch[2]
            : null,
        );
      } catch (error) {
        return apiFailure(error, "Campaign management API error", "The campaign could not be updated.");
      }
    }

    if (url.pathname === "/api/catalog/import") {
      try {
        return await handleCreatureCatalogImport(request, env);
      } catch (error) {
        return apiFailure(error, "Creature catalog import error", "The creature catalog batch could not be imported.");
      }
    }

    if (url.pathname === "/api/catalog/actions/import") {
      try {
        return await handleCreatureCatalogActionImport(request, env);
      } catch (error) {
        return apiFailure(error, "Creature catalog action import error", "The catalog actions could not be imported.");
      }
    }

    if (url.pathname === "/api/catalog/assets/display/import") {
      try {
        return await handleCreatureDisplayAssetImport(request, env);
      } catch (error) {
        return apiFailure(error, "Creature display asset import error", "The creature display assets could not be imported.");
      }
    }

    if (url.pathname.startsWith(CATALOG_DISPLAY_ASSET_PREFIX)) {
      const key = url.pathname.slice(CATALOG_DISPLAY_ASSET_PREFIX.length);
      return handleCreatureDisplayAsset(env, key);
    }

    if (url.pathname.startsWith("/creature-assets/")) {
      const key = url.pathname.slice("/creature-assets/".length);
      return handleCreatureAsset(request, env, key);
    }

    if (url.pathname.startsWith("/map-assets/")) {
      const key = url.pathname.slice("/map-assets/".length);
      return handleMapAsset(request, env, key);
    }

    const handoutMatch = url.pathname.match(HANDOUT_API_ROUTE);
    if (handoutMatch) {
      ctx.waitUntil(reconcileStorageLifecycle(env.DB, env.MAP_ASSETS).catch(() => undefined));
      try {
        const code = codeFromPath(handoutMatch[1]);
        const handoutId = handoutMatch[2];
        const variant = handoutMatch[3];
        if (!handoutId) return await handleHandoutUpload(request, env, code);
        if (variant === "thumbnail" || variant === "display") {
          return await handleHandoutAsset(request, env, code, handoutId, variant);
        }
        return json({ error: "Handout route not found." }, { status: 404 });
      } catch (error) {
        return apiFailure(error, "Handout API error", "The handout service is temporarily unavailable.");
      }
    }

    const apiMatch = url.pathname.match(API_ROUTE);
    if (apiMatch) {
      const telemetry = createApiRequestTelemetry(request, apiMatch[2]);
      try {
        const response = await handleApi(
          request,
          env,
          ctx,
          codeFromPath(apiMatch[1]),
          apiMatch[2],
          telemetry,
        );
        return finishApiRequest(response, telemetry);
      } catch (error) {
        return finishApiRequest(
          apiFailure(error, "Battle map API error", "The encounter service is temporarily unavailable.", telemetry),
          telemetry,
        );
      }
    }

    if (url.pathname === "/_vinext/image") {
      if (!env.IMAGES) {
        const path = url.searchParams.get("url");
        return path?.startsWith("/")
          ? env.ASSETS.fetch(new Request(new URL(path, request.url)))
          : new Response("Invalid image URL", { status: 400 });
      }
      const images = env.IMAGES;
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(
        request,
        {
          fetchAsset: (path) =>
            env.ASSETS.fetch(new Request(new URL(path, request.url))),
          transformImage: async (body, { width, format, quality }) => {
            const result = await images.input(body)
              .transform(width > 0 ? { width } : {})
              .output({ format, quality });
            return result.response();
          },
        },
        allowedWidths,
      );
    }

    return handler.fetch(request, env, ctx);
  },
};

export default worker;
