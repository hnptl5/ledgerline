/*
 * Users, sessions and login rate limits. No Next.js imports, so tests can use it;
 * cookie handling lives in ./session.ts.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { getDb, schema } from "../db/client.ts";
import { seedDeltaFills } from "../data/seed.ts";
import { hashPassword, MIN_PASSWORD, verifyPassword } from "./password.ts";

const { appUser, session, loginAttempt, brokerAccount, fill } = schema;

export const SESSION_DAYS = 30;
const WINDOW_MIN = 15;
const MAX_FAILS = 5;

const sha256 = (s: string) => createHash("sha256").update(s).digest("base64url");

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function hasAnyUser(): Promise<boolean> {
  const rows = await getDb().select({ id: appUser.id }).from(appUser).limit(1);
  return rows.length > 0;
}

export type CreateOwnerResult = { ok: true; userId: string } | { ok: false; error: string };

/**
 * Creates the one owner account, only while no user exists, plus the two broker
 * accounts and sample Delta trades. Pass `allowAdditional` only from tests.
 */
export async function createOwner(
  emailRaw: string,
  password: string,
  opts: { allowAdditional?: boolean; seed?: boolean } = {},
): Promise<CreateOwnerResult> {
  const email = normaliseEmail(emailRaw);
  if (!validEmail(email)) return { ok: false, error: "Enter a valid email address." };
  if (password.length < MIN_PASSWORD) return { ok: false, error: `Use at least ${MIN_PASSWORD} characters.` };
  if (password.length > 200) return { ok: false, error: "That password is too long." };

  const db = getDb();
  const id = `u_${randomUUID()}`;
  const hash = await hashPassword(password);
  // Insert only if the table is empty, in one statement, so two first visits can't both win.
  const inserted = opts.allowAdditional
    ? await db.insert(appUser).values({ id, email, passwordHash: hash }).onConflictDoNothing().returning({ id: appUser.id })
    : await db.execute(sql`
        insert into app_user (id, email, password_hash)
        select ${id}, ${email}, ${hash}
        where not exists (select 1 from app_user)
        returning id`).then((r) => r.rows);
  if (inserted.length === 0) return { ok: false, error: "This Ledgerline already has an owner. Sign in instead." };

  const deltaId = `acc_${randomUUID()}`;
  const tosId = `acc_${randomUUID()}`;
  await db.insert(brokerAccount).values([
    { id: deltaId, userId: id, name: "Delta India", connector: "delta_india", currency: "INR", timeZone: "Asia/Kolkata" },
    { id: tosId, userId: id, name: "thinkorswim", connector: "schwab", currency: "USD", timeZone: "Asia/Kolkata" },
  ]);
  if (opts.seed !== false) {
    const rows = seedDeltaFills().map((f) => ({
      ...f,
      id: `f_${randomUUID()}`,
      accountId: deltaId,
      option: f.option ?? null,
      orderId: f.orderId ?? null,
      positionEffect: f.positionEffect ?? null,
      orderType: f.orderType ?? null,
      importId: null,
    }));
    for (let i = 0; i < rows.length; i += 200) await db.insert(fill).values(rows.slice(i, i + 200));
  }
  return { ok: true, userId: id };
}

/* Rate limiting ----------------------------------------------------------- */

async function recentFails(key: string): Promise<number> {
  const since = new Date(Date.now() - WINDOW_MIN * 60_000).toISOString();
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(loginAttempt)
    .where(and(eq(loginAttempt.key, key), eq(loginAttempt.ok, false), gt(loginAttempt.at, since)));
  return row?.n ?? 0;
}

export type LoginResult = { ok: true; userId: string } | { ok: false; error: string; limited?: boolean };

export async function verifyLogin(emailRaw: string, password: string, ip: string): Promise<LoginResult> {
  const email = normaliseEmail(emailRaw);
  const keys = [`ip:${sha256(ip)}`, `email:${sha256(email)}`];
  const fails = await Promise.all(keys.map(recentFails));
  if (fails.some((n) => n >= MAX_FAILS)) {
    return { ok: false, limited: true, error: `Too many tries. Wait ${WINDOW_MIN} minutes and try again.` };
  }
  const db = getDb();
  const [user] = await db.select().from(appUser).where(eq(appUser.email, email)).limit(1);
  // Hash even when the user doesn't exist, so timing doesn't reveal which emails exist.
  const ok = user ? await verifyPassword(password, user.passwordHash) : (await hashPassword(password), false);
  await db.insert(loginAttempt).values(keys.map((key) => ({ key, ok })));
  if (Math.random() < 0.05) {
    await db.delete(loginAttempt).where(lt(loginAttempt.at, new Date(Date.now() - 86_400_000).toISOString()));
  }
  if (!ok || !user) return { ok: false, error: "That email and password don't match." };
  return { ok: true, userId: user.id };
}

/* Sessions ---------------------------------------------------------------- */

/** Returns the raw token for the cookie; only its hash is stored. */
export async function createSessionRow(userId: string, userAgent?: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await getDb()
    .insert(session)
    .values({ idHash: sha256(token), userId, expiresAt: expiresAt.toISOString(), userAgent: userAgent?.slice(0, 200) ?? null });
  return { token, expiresAt };
}

export async function findSessionUser(token: string): Promise<{ id: string; email: string } | null> {
  const now = new Date().toISOString();
  const [row] = await getDb()
    .select({ id: appUser.id, email: appUser.email })
    .from(session)
    .innerJoin(appUser, eq(appUser.id, session.userId))
    .where(and(eq(session.idHash, sha256(token)), gt(session.expiresAt, now)))
    .limit(1);
  return row ?? null;
}

export async function deleteSessionRow(token: string): Promise<void> {
  await getDb().delete(session).where(eq(session.idHash, sha256(token)));
}

export async function deleteAllSessions(userId: string): Promise<void> {
  await getDb().delete(session).where(eq(session.userId, userId));
}

/** Tests only: removes a user and, by cascade, everything they own. */
export async function deleteUser(userId: string): Promise<void> {
  await getDb().delete(appUser).where(eq(appUser.id, userId));
}
