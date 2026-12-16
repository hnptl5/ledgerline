// Vercel build: apply database migrations on production deploys only, then build.
// Preview and development builds never touch the production database.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const run = (args) => {
  const r = spawnSync(process.execPath, args, { stdio: "inherit", env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

if (process.env.VERCEL_ENV === "production") {
  console.log("Production deploy: applying migrations");
  run(["scripts/migrate.mjs"]);
} else {
  console.log(`Skipping migrations (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"})`);
}
run([require.resolve("next/dist/bin/next"), "build"]);
