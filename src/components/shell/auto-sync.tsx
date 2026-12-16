import { after } from "next/server";
import { getUser } from "@/lib/auth/session";
import { deltaSyncHere, syncStale } from "@/lib/brokers/delta/sync";

/** Renders nothing. After the page is sent, syncs this user's broker accounts if they're stale. */
export async function AutoSync() {
  const user = await getUser();
  if (user && deltaSyncHere()) {
    after(async () => {
      try {
        await syncStale({ userId: user.id });
      } catch {
        /* recorded in sync_run; never break a page for it */
      }
    });
  }
  return null;
}
