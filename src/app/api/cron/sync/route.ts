import { createHash, timingSafeEqual } from "node:crypto";
import { syncStale } from "@/lib/brokers/delta/sync";

/** Vercel Cron calls this with `Authorization: Bearer <CRON_SECRET>`. */
function authorised(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const a = createHash("sha256").update(header).digest();
  const b = createHash("sha256").update(`Bearer ${secret}`).digest();
  return timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  if (!authorised(request.headers.get("authorization"))) {
    return Response.json({ error: "unauthorised" }, { status: 401 });
  }
  const synced = await syncStale({ minutes: 10 });
  return Response.json({ ok: true, accountsSynced: synced });
}
