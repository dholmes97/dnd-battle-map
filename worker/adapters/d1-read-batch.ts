// D1 returns heterogeneous result sets in statement order. Bind each result
// to its query name here so a skipped private query cannot shift other fields.
export async function readBatch<Rows>(
  db: D1Database,
  queries: { [K in keyof Rows]: D1PreparedStatement | null },
): Promise<{ [K in keyof Rows]: Rows[K][] }> {
  const keys = Object.keys(queries) as (keyof Rows)[];
  const statements = keys.flatMap((key) => queries[key] ?? []);
  const results = await db.batch(statements);
  let index = 0;
  return Object.fromEntries(keys.map((key) => [
    key, queries[key] ? results[index++].results : [],
  ])) as { [K in keyof Rows]: Rows[K][] };
}
