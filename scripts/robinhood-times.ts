/*
 * Put exact execution times on imported Robinhood fills.
 *   node --conditions=react-server --env-file=.env.sync scripts/robinhood-times.ts .private/robinhood-executions.json          (preview)
 *   node --conditions=react-server --env-file=.env.sync scripts/robinhood-times.ts .private/robinhood-executions.json --apply  (write)
 * Only the time of matched fills changes.
 */
import { readFileSync } from "node:fs";
import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "../src/lib/db/client.ts";
import { matchTimes, type Execution } from "../src/lib/importers/robinhood-times.ts";

const file = process.argv[2];
const apply = process.argv.includes("--apply");
if (!file) {
  console.log("Give the executions file, e.g. .private/robinhood-executions.json");
  process.exit(1);
}
const { executions } = JSON.parse(readFileSync(file, "utf8")) as { executions: Execution[] };
const db = getDb();
const accounts = await db.select().from(schema.brokerAccount).where(eq(schema.brokerAccount.connector, "robinhood_csv"));
if (!accounts.length) {
  console.log("No Robinhood account in Ledgerline yet. Add it in Settings and import the report first.");
  process.exit(1);
}
const rows = await db.select().from(schema.fill).where(inArray(schema.fill.accountId, accounts.map((a) => a.id)));
const fills = rows.map((r) => ({ id: r.id, symbol: r.symbol, side: r.side as "buy" | "sell", qty: Number(r.qty), price: Number(r.price), time: new Date(r.time).toISOString() }));
const { updates, unmatched, unused } = matchTimes(fills, executions);
console.log(`${fills.length} fills · ${updates.length} to update · ${unmatched.length} without a match · ${unused.length} executions not in Ledgerline`);
for (const u of unmatched) console.log(`  no match: ${u.time.slice(0, 10)} ${u.side} ${u.qty} ${u.symbol}`);
for (const x of unused) console.log(`  not imported: ${x.time.slice(0, 10)} ${x.side} ${x.qty} ${x.symbol}`);
if (!apply) {
  console.log("Preview only. Add --apply to write.");
  process.exit(0);
}
for (const u of updates) await db.update(schema.fill).set({ time: u.time }).where(eq(schema.fill.id, u.id));
console.log(`Updated ${updates.length} fill times.`);
process.exit(0);
