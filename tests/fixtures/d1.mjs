import { readFile, readdir } from "node:fs/promises";
import { Miniflare } from "miniflare";

const directory = new URL("../../drizzle/", import.meta.url);
const migrations = (await readdir(directory)).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
const batches = await Promise.all(migrations.map(async (name) => {
  const sql = await readFile(new URL(name, directory), "utf8");
  return sql.split("--> statement-breakpoint").map((statement) => statement.trim()).filter(Boolean);
}));

export async function withDatabase(run) {
  const server = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response('ok') } }",
    compatibilityDate: "2026-05-22",
    d1Databases: ["DB"],
    r2Buckets: ["MAP_ASSETS"],
  });
  try {
    const db = await server.getD1Database("DB");
    for (const statements of batches) {
      await db.batch(statements.map((sql) => db.prepare(sql)));
    }
    return await run(db, await server.getR2Bucket("MAP_ASSETS"));
  } finally {
    await server.dispose();
  }
}
