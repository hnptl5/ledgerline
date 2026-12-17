/*
 * One-off: fetch Delta fills again (read-only) for the whole history Ledgerline
 * holds and fill in leverage and margin on fills saved before they were kept.
 *   node --conditions=react-server --env-file=.env.sync scripts/delta-margin-backfill.ts
 */
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "../src/lib/db/client.ts";
import { deltaGetAll } from "../src/lib/brokers/delta/client.ts";
import { addMissingMargin, loadCreds } from "../src/lib/brokers/delta/sync.ts";
import { conversionRate, mapFill, settlingAsset, type DeltaApiFill } from "../src/lib/brokers/delta/mapping.ts";

const db = getDb();
for (const acc of await db.select().from(schema.brokerAccount).where(eq(schema.brokerAccount.connector, "delta_india"))) {
  const creds = await loadCreds(acc.id);
  if (!creds) {
    console.log(`${acc.name}: no key saved`);
    continue;
  }
  const [first] = await db.select({ t: sql<string>`min(${schema.fill.time})` }).from(schema.fill).where(eq(schema.fill.accountId, acc.id));
  const from = first?.t ? new Date(first.t).getTime() - 86_400_000 : Date.now() - 95 * 86_400_000;
  const { items, complete } = await deltaGetAll<DeltaApiFill>("/v2/fills", { start_time: from * 1000, end_time: Date.now() * 1000, page_size: 50 }, creds);
  const mapped = items.map((f) => mapFill(f, acc.id, conversionRate(settlingAsset(f), acc.currency as "INR" | "USD") ?? 1));
  const n = await addMissingMargin(acc.id, mapped);
  console.log(`${acc.name}: ${items.length} fills from Delta${complete ? "" : " (stopped early)"}, ${mapped.filter((f) => f.margin != null).length} with margin, ${n} updated`);
}
process.exit(0);
