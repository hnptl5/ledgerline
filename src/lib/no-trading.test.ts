/* Ledgerline is read-only towards brokers: no order endpoints may appear in the code. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const FORBIDDEN = [/\/orders\b/i, /place_?order/i, /\/v2\/orders/i, /cancel_?order/i, /\/positions\/(close|change_margin)/i];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|tsx|mjs|js)$/.test(n) && !n.endsWith(".test.ts") ? [p] : [];
  });
}

test("no broker order endpoints in src/", () => {
  const hits = files(root).flatMap((f) => {
    const text = readFileSync(f, "utf8");
    return FORBIDDEN.filter((re) => re.test(text)).map((re) => `${path.relative(root, f)}: ${re}`);
  });
  assert.deepEqual(hits, []);
});
