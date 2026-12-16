// Vercel build: apply database migrations on production deploys only, then build.
// Preview and development builds never touch the production database.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const run = (args) => {
  const r = spawnSync(process.execPath, args, { stdio: "inherit", env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

// Check the production settings before anything uses them. Names only are
// printed, never values.
function checkEnv() {
  const problems = [];
  for (const name of ["DATABASE_URL", "DATABASE_URL_UNPOOLED"]) {
    const v = (process.env[name] ?? "").trim();
    let ok = false;
    try {
      ok = /^postgres(ql)?:$/.test(new URL(v).protocol);
    } catch {}
    if (!ok) problems.push(`${name} must be the connection string starting with postgresql:// (it is ${v ? "something else" : "empty"})`);
  }
  const key = (process.env.LEDGERLINE_ENC_KEY ?? "").trim();
  if (Buffer.from(key, "base64").length !== 32)
    problems.push("LEDGERLINE_ENC_KEY must be the 44-character value from .env.local");
  if ((process.env.CRON_SECRET ?? "").trim().length < 16)
    problems.push("CRON_SECRET must be a random string of at least 16 characters");
  if (problems.length) {
    console.error("Production settings need fixing in Vercel → Settings → Environment Variables:");
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log("Production settings look right (4 checked)");
}

if (process.env.VERCEL_ENV === "production") {
  checkEnv();
  console.log("Production deploy: applying migrations");
  run(["scripts/migrate.mjs"]);
} else {
  console.log(`Skipping migrations (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"})`);
}
run([require.resolve("next/dist/bin/next"), "build"]);
