"use server";

import { redirect } from "next/navigation";
import { clientIp, startSession } from "@/lib/auth/session";
import { createOwner, verifyLogin } from "@/lib/auth/users";

export type AuthState = { error?: string; email?: string };

const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};

export async function setupOwner(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = str(form, "email");
  const password = str(form, "password");
  if (password !== str(form, "confirm")) return { error: "The two passwords don't match.", email };
  const res = await createOwner(email, password);
  if (!res.ok) return { error: res.error, email };
  await startSession(res.userId);
  redirect("/");
}

export async function signIn(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = str(form, "email").slice(0, 254);
  const password = str(form, "password").slice(0, 200);
  if (!email || !password) return { error: "Enter your email and password.", email };
  const res = await verifyLogin(email, password, await clientIp());
  if (!res.ok) return { error: res.error, email };
  await startSession(res.userId);
  redirect("/");
}
