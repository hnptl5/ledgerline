import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSessionRow, deleteAllSessions, deleteSessionRow, findSessionUser } from "./users";

export const SESSION_COOKIE = "ll-session";

export async function startSession(userId: string): Promise<void> {
  const ua = (await headers()).get("user-agent") ?? undefined;
  const { token, expiresAt } = await createSessionRow(userId, ua);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** The signed-in user, or null. Deduplicated per request. */
export const getUser = cache(async (): Promise<{ id: string; email: string } | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  return findSessionUser(token);
});

export async function requireUser(): Promise<{ id: string; email: string }> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

export async function endSession(everywhere = false): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (everywhere) {
    const user = await getUser();
    if (user) await deleteAllSessions(user.id);
  } else if (token) {
    await deleteSessionRow(token);
  }
  jar.delete(SESSION_COOKIE);
}

/** Best-effort client IP for rate limiting (Vercel sets x-forwarded-for). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}
