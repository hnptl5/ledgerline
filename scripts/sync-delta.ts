/*
 * Delta sync, run from your own computer every 15 minutes.
 * Delta India only accepts API keys from whitelisted Indian IP addresses, so
 * this runs here (your home IP) instead of on the hosted server, and writes
 * new fills to the database named in .env.sync. Read-only towards Delta.
 *
 *   node --conditions=react-server --env-file=.env.sync scripts/sync-delta.ts
 *
 * Skips an account synced in the last 10 minutes (by this or another computer);
 * add --now to sync regardless.
 */
import { syncStale } from "../src/lib/brokers/delta/sync.ts";

const stamp = new Date().toISOString();
try {
  const results = await syncStale({ minutes: process.argv.includes("--now") ? 0 : 10 });
  if (!results.length) console.log(`${stamp} nothing to do (synced recently)`);
  for (const r of results)
    console.log(`${stamp} ${r.status === "ok" ? "ok" : "ERROR"} ${r.fillsAdded} new fill(s)${r.error ? ` · ${r.error}` : ""}`);
  process.exitCode = results.some((r) => r.status === "error") ? 1 : 0;
} catch (err) {
  console.log(`${stamp} ERROR ${err instanceof Error ? err.message : "sync failed"}`);
  process.exitCode = 1;
}
