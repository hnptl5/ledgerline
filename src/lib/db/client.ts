import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema.ts";

export type DB = NeonHttpDatabase<typeof schema>;

let db: DB | undefined;

/** One HTTP-based Drizzle client per process. Server only: reads DATABASE_URL. */
export function getDb(): DB {
  if (db) return db;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");
  db = drizzle(neon(url), { schema });
  return db;
}

export { schema };
