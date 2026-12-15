"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { endSession } from "@/lib/auth/session";
import { ACCOUNT_COOKIE, getActiveAccount } from "@/lib/session";
import { clearSampleData, getAccount, importTosStatement, updateJournal } from "@/lib/data/store";

export async function setActiveAccount(id: string) {
  if (!(await getAccount(id))) return;
  (await cookies()).set(ACCOUNT_COOKIE, id, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 365 });
  refreshAll();
}

export type ImportState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "done"; fileName: string; found: number; added: number; duplicates: number; warnings: string[] };

/** Data changes show on every screen (dashboard, trades, calendar), so revalidate the whole app. */
function refreshAll() {
  revalidatePath("/", "layout");
}

const MAX_BYTES = 5 * 1024 * 1024;

export async function importCsv(_prev: ImportState, form: FormData): Promise<ImportState> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { status: "error", message: "Choose a CSV file first." };
  if (file.size > MAX_BYTES) return { status: "error", message: "That file is over 5 MB. Export a shorter date range." };
  if (!/\.csv$/i.test(file.name)) return { status: "error", message: "That isn't a .csv file." };
  const { account } = await getActiveAccount();
  if (account.connector !== "schwab" && account.connector !== "tos_csv") {
    return { status: "error", message: `CSV upload for ${account.name} isn't ready yet. Switch to your thinkorswim account.` };
  }
  try {
    const batch = await importTosStatement(account.id, file.name, await file.text());
    if (batch.fillsFound === 0) {
      return { status: "error", message: batch.warnings[0] ?? "No trades found in that file." };
    }
    refreshAll();
    return {
      status: "done",
      fileName: file.name,
      found: batch.fillsFound,
      added: batch.fillsAdded,
      duplicates: batch.duplicates,
      warnings: batch.warnings,
    };
  } catch {
    return { status: "error", message: "Something went wrong reading that file. Nothing was saved." };
  }
}

export async function saveNotes(key: string, notes: string) {
  await updateJournal(key, { notes: notes.slice(0, 20_000) });
  refreshAll();
}

export async function saveTags(key: string, tags: string[]) {
  const clean = [...new Set(tags.map((t) => t.trim().slice(0, 60)).filter(Boolean))].slice(0, 30);
  await updateJournal(key, { tags: clean });
  refreshAll();
}

export async function savePlan(key: string, plannedStop: number | null, plannedTarget: number | null) {
  await updateJournal(key, {
    plannedStop: plannedStop ?? undefined,
    plannedTarget: plannedTarget ?? undefined,
  });
  refreshAll();
}

export async function removeSampleData() {
  const { account } = await getActiveAccount();
  await clearSampleData(account.id);
  refreshAll();
}

export async function signOut() {
  await endSession(false);
  redirect("/login");
}

export async function signOutEverywhere() {
  await endSession(true);
  redirect("/login");
}
