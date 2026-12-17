/*
 * Import Robinhood fills pulled through the Robinhood connector (read-only)
 * into the Robinhood account named in Ledgerline.
 *   node --conditions=react-server --env-file=.env.sync scripts/robinhood-import.ts .private/robinhood-executions.json          (preview)
 *   node --conditions=react-server --env-file=.env.sync scripts/robinhood-import.ts .private/robinhood-executions.json --apply  (write)
 * Fills already in Ledgerline (same Robinhood execution id) are skipped.
 *   ... scripts/robinhood-import.ts --last   prints the newest Robinhood fill time (UTC) and exits.
 */
import { readFileSync } from "node:fs";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "../src/lib/db/client.ts";
import { saveFills } from "../src/lib/data/repo.ts";
import { executionsToFills, type RobinhoodExecution } from "../src/lib/brokers/robinhood/executions.ts";
import { groupTrades } from "../src/lib/domain/grouping.ts";

const file = process.argv[2];
const apply = process.argv.includes("--apply");
if (file === "--last") {
  const db = getDb();
  const [acc] = await db.select().from(schema.brokerAccount).where(eq(schema.brokerAccount.connector, "robinhood_csv"));
  const [row] = acc ? await db.select({ time: schema.fill.time }).from(schema.fill).where(eq(schema.fill.accountId, acc.id)).orderBy(desc(schema.fill.time)).limit(1) : [];
  console.log(row ? new Date(row.time).toISOString() : "none");
  process.exit(0);
}
if (!file) {
  console.log("Give the executions file, e.g. .private/robinhood-executions.json");
  process.exit(1);
}
const { executions } = JSON.parse(readFileSync(file, "utf8")) as { executions: RobinhoodExecution[] };
const accounts = await getDb().select().from(schema.brokerAccount).where(eq(schema.brokerAccount.connector, "robinhood_csv"));
if (accounts.length !== 1) {
  console.log(accounts.length ? "More than one Robinhood account; say which one." : "No Robinhood account in Ledgerline yet. Add it in Settings first.");
  process.exit(1);
}
const account = accounts[0];
const parsed = executionsToFills(executions, account.id);
const trades = groupTrades(parsed.fills.map((f, i) => ({ ...f, id: `p${i}` })));
const closed = trades.filter((t) => t.closedAt);
console.log(`${account.name}: ${parsed.fills.length} fills → ${closed.length} closed trades, net ${closed.reduce((s, t) => s + t.netPnl, 0).toFixed(2)} USD; ${trades.length - closed.length} open`);
parsed.warnings.forEach((w) => console.log("warn:", w));
if (!apply) {
  console.log("Preview only. Add --apply to write.");
  process.exit(0);
}
const batch = await saveFills(account.id, { source: "api", fileName: "Robinhood connector" }, { fills: parsed.fills, events: [], warnings: parsed.warnings });
console.log(`Added ${batch.fillsAdded} fills (${batch.duplicates} already there).`);
process.exit(0);
