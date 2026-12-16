/*
 * Replace the saved Delta API key in the database named in .env.sync.
 * Run on a computer whose IP is whitelisted on the key (Delta checks it):
 *   npm run delta:key
 * You type the key and secret here yourself; the secret isn't shown or logged.
 * The key is checked with Delta, then stored encrypted, like the web form does.
 */
import { createInterface } from "node:readline/promises";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../src/lib/db/client.ts";
import { seal } from "../src/lib/crypto/secrets.ts";
import { testDeltaKey } from "../src/lib/brokers/delta/sync.ts";

// Piped input (not a terminal): read lines one by one from a single reader.
const piped = process.stdin.isTTY ? null : createInterface({ input: process.stdin })[Symbol.asyncIterator]();

async function ask(q: string): Promise<string> {
  if (piped) {
    process.stdout.write(q);
    const r = await piped.next();
    return (r.done ? "" : String(r.value)).trim();
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = await rl.question(q);
  rl.close();
  return a.trim();
}

/** Reads a line without showing what's typed. */
function askHidden(q: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) return ask(q);
  process.stdout.write(q);
  return new Promise((resolve) => {
    let text = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          return resolve(text.trim());
        }
        if (ch === "\u0003") process.exit(130); // Ctrl+C
        if (ch === "\u007f" || ch === "\b") text = text.slice(0, -1);
        else text += ch;
      }
    };
    stdin.on("data", onData);
  });
}

const db = getDb();
const accounts = await db.select().from(schema.brokerAccount).where(eq(schema.brokerAccount.connector, "delta_india"));
if (!accounts.length) {
  console.log("No Delta account found in this database.");
  process.exit(1);
}
const account = accounts.length === 1 ? accounts[0] : accounts[Number(await ask(accounts.map((a, i) => `${i + 1}. ${a.name}`).join("\n") + "\nWhich account? ")) - 1];
if (!account) process.exit(1);

const apiKey = await ask(`New API key for ${account.name}: `);
const apiSecret = await askHidden("API secret (hidden): ");
if (!/^[A-Za-z0-9_-]{8,128}$/.test(apiKey) || !/^[A-Za-z0-9_-]{8,256}$/.test(apiSecret)) {
  console.log("That doesn't look like a Delta key and secret. Nothing changed.");
  process.exit(1);
}
console.log("Checking with Delta…");
const test = await testDeltaKey({ apiKey, apiSecret });
if (!test.ok) {
  console.log(`Delta said: ${test.error} Nothing changed.`);
  process.exit(1);
}
const sealed = seal(JSON.stringify({ apiKey, apiSecret }), account.id);
const now = new Date().toISOString();
await db
  .insert(schema.brokerSecret)
  .values({ accountId: account.id, ...sealed, updatedAt: now })
  .onConflictDoUpdate({ target: schema.brokerSecret.accountId, set: { ...sealed, updatedAt: now } });
console.log(`Saved. The next sync uses the new key. Delete the old key in Delta once you're happy.`);
process.exit(0);
