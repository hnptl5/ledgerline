// Applies db/migrations/*.sql in order, once each, inside a transaction.
// Usage: npm run db:migrate   (reads DATABASE_URL_UNPOOLED, else DATABASE_URL)
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Pool } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL (see .env.example).");
  process.exit(1);
}
const dir = path.join(import.meta.dirname, "..", "db", "migrations");
const pool = new Pool({ connectionString: url });
const client = await pool.connect();
try {
  await client.query(`create table if not exists _migration (name text primary key, applied_at timestamptz not null default now())`);
  const done = new Set((await client.query("select name from _migration")).rows.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  for (const name of files) {
    if (done.has(name)) continue;
    const sql = await readFile(path.join(dir, name), "utf8");
    await client.query("begin");
    try {
      await client.query(sql);
      await client.query("insert into _migration(name) values ($1)", [name]);
      await client.query("commit");
      console.log(`applied ${name}`);
    } catch (err) {
      await client.query("rollback");
      throw new Error(`${name}: ${err.message}`);
    }
  }
  console.log("database is up to date");
} finally {
  client.release();
  await pool.end();
}
