// Local dev on a PC where Windows Application Control blocks Next's native
// SWC binary: run webpack with the WebAssembly compiler instead.
// Usage: npm run dev:local -- --port 3100
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const wasmDir = path.dirname(require.resolve("@next/swc-wasm-nodejs/package.json"));
const nextBin = require.resolve("next/dist/bin/next");

const child = spawn(process.execPath, [nextBin, "dev", "--webpack", ...process.argv.slice(2)], {
  stdio: "inherit",
  env: { ...process.env, NEXT_TEST_WASM_DIR: wasmDir },
});
child.on("exit", (code) => process.exit(code ?? 0));
