"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { endSession } from "@/lib/auth/session";
import { ACCOUNT_COOKIE, getActiveAccount } from "@/lib/session";
import { addRule, archivePlaybook, bulkUpdate, saveGoals, updateAccount, addAccount, relabel, addShot, setShotCaption, deleteShot, archiveRule, createPlaybook, updatePlaybook, clearSampleData, getAccount, importCsvFile, removeBrokerKey, saveJournalDay, setDeltaKey, updateJournal } from "@/lib/data/store";
import { deltaSyncHere, syncDeltaAccount, testDeltaKey } from "@/lib/brokers/delta/sync";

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
  try {
    const batch = await importCsvFile(account.id, file.name, await file.text());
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

/* Delta India API key ------------------------------------------------------ */

export type DeltaKeyState = { status: "idle" } | { status: "error"; message: string } | { status: "saved"; fillsAdded: number; syncError?: string };

export async function saveDeltaKey(_prev: DeltaKeyState, form: FormData): Promise<DeltaKeyState> {
  const { account } = await getActiveAccount();
  if (account.connector !== "delta_india") return { status: "error", message: "Switch to your Delta account first." };
  const apiKey = String(form.get("apiKey") ?? "").trim();
  const apiSecret = String(form.get("apiSecret") ?? "").trim();
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(apiKey) || !/^[A-Za-z0-9_-]{8,256}$/.test(apiSecret)) {
    return { status: "error", message: "Paste the API key and secret exactly as Delta shows them." };
  }
  if (!deltaSyncHere())
    return { status: "error", message: "Delta only accepts keys from whitelisted Indian IP addresses, so the key is changed on your own computer: run npm run delta:key there." };
  const test = await testDeltaKey({ apiKey, apiSecret });
  if (!test.ok) return { status: "error", message: test.error };
  if (!(await setDeltaKey(account.id, { apiKey, apiSecret }))) return { status: "error", message: "Couldn't save the key." };
  const res = await syncDeltaAccount(account.id);
  refreshAll();
  return { status: "saved", fillsAdded: res.fillsAdded, syncError: res.error };
}

export async function removeDeltaKey() {
  const { account } = await getActiveAccount();
  await removeBrokerKey(account.id);
  refreshAll();
}

export async function syncNow() {
  const { account } = await getActiveAccount();
  // getActiveAccount only returns accounts the signed-in user owns.
  if (account.connector === "delta_india" && deltaSyncHere()) await syncDeltaAccount(account.id);
  refreshAll();
}

/* Daily journal ---------------------------------------------------------- */

export type JournalSaveState = { status: "idle" } | { status: "saved"; at: string } | { status: "error"; message: string };

/** Saves one day's journal for the active account. Rule ids not owned by the user are dropped in the store. */
export async function saveJournal(_prev: JournalSaveState, form: FormData): Promise<JournalSaveState> {
  const day = String(form.get("day") ?? "");
  const { account } = await getActiveAccount();
  const rating = Number(form.get("rating") ?? "");
  const saved = await saveJournalDay(account.id, day, {
    plan: String(form.get("plan") ?? ""),
    review: String(form.get("review") ?? ""),
    rating: Number.isInteger(rating) ? rating : undefined,
    mood: String(form.get("mood") ?? "") || undefined,
    followed: form.getAll("followed").map(String),
  });
  if (!saved) return { status: "error", message: "That day couldn't be saved. Reload the page and try again." };
  refreshAll();
  return { status: "saved", at: saved.updatedAt ?? new Date().toISOString() };
}

export async function addTradingRule(text: string): Promise<{ ok: boolean }> {
  const r = await addRule(String(text ?? ""));
  refreshAll();
  return { ok: !!r };
}

export async function removeTradingRule(id: string) {
  await archiveRule(String(id ?? ""));
  refreshAll();
}

/* Playbooks -------------------------------------------------------------- */

export type PlaybookFormState = { status: "idle" } | { status: "saved" } | { status: "error"; message: string };

function playbookFrom(form: FormData) {
  const ids = form.getAll("criterionId").map(String);
  const texts = form.getAll("criterion").map(String);
  return {
    name: String(form.get("name") ?? ""),
    description: String(form.get("description") ?? ""),
    criteria: texts.map((text, i) => ({ id: ids[i] || undefined, text })),
  };
}

/** Creates (no id) or updates a playbook. A new one opens its own page. */
export async function savePlaybook(_prev: PlaybookFormState, form: FormData): Promise<PlaybookFormState> {
  const id = String(form.get("id") ?? "");
  const input = playbookFrom(form);
  if (!input.name.trim()) return { status: "error", message: "Give the playbook a name." };
  if (!id) {
    const pb = await createPlaybook(input);
    if (!pb) return { status: "error", message: "That playbook couldn't be created. Try again." };
    refreshAll();
    redirect(`/playbooks/${pb.id}`);
  }
  const pb = await updatePlaybook(id, input);
  if (!pb) return { status: "error", message: "That playbook couldn't be saved. Reload the page and try again." };
  refreshAll();
  return { status: "saved" };
}

export async function removePlaybook(id: string) {
  await archivePlaybook(String(id ?? ""));
  refreshAll();
  redirect("/playbooks");
}

/** Links a trade to a playbook (or none) with the criteria it met. */
export async function setTradePlaybook(key: string, playbookId: string | null, checks: string[]): Promise<{ ok: boolean }> {
  const j = await updateJournal(key, { playbookId: playbookId || undefined, playbookChecks: playbookId ? checks.map(String) : [] });
  refreshAll();
  return { ok: !!j };
}

/* Trade list ------------------------------------------------------------- */

export async function saveMistakes(key: string, mistakes: string[]) {
  const clean = [...new Set(mistakes.map((m) => String(m).trim().replace(/\s+/g, " ").slice(0, 60)).filter(Boolean))].slice(0, 30);
  await updateJournal(key, { mistakes: clean });
  refreshAll();
}

export type BulkState = { status: "idle" } | { status: "done"; message: string } | { status: "error"; message: string };

/** One change to every selected trade (checkboxes named "key"). */
export async function bulkEdit(_prev: BulkState, form: FormData): Promise<BulkState> {
  const keys = form.getAll("key").map(String);
  const op = String(form.get("op") ?? "");
  if (!keys.length) return { status: "error", message: "Select at least one trade first." };
  let n = 0;
  if (op === "tag") {
    const tag = String(form.get("tag") ?? "").trim();
    if (!tag) return { status: "error", message: "Type the tag to add." };
    n = await bulkUpdate(keys, { addTag: tag });
  } else if (op === "mistake") {
    const m = String(form.get("mistake") ?? "").trim();
    if (!m) return { status: "error", message: "Choose or type the mistake to add." };
    n = await bulkUpdate(keys, { addMistake: m });
  } else if (op === "playbook") {
    const id = String(form.get("playbook") ?? "");
    n = await bulkUpdate(keys, { playbookId: id === "none" || !id ? null : id });
  } else {
    return { status: "error", message: "Pick an action." };
  }
  refreshAll();
  const skipped = keys.length - n;
  return {
    status: "done",
    message: `Updated ${n} trade${n === 1 ? "" : "s"}${skipped ? `; ${skipped} already had it` : ""}.`,
  };
}

/* Goals ------------------------------------------------------------------ */

export type GoalsState = { status: "idle" } | { status: "saved" } | { status: "error"; message: string };

export async function saveGoalsForm(_prev: GoalsState, form: FormData): Promise<GoalsState> {
  const { account } = await getActiveAccount();
  const fields = ["dailyMaxLoss", "maxLossPerTrade", "maxTradesPerDay", "dailyProfitGoal", "monthlyGoal"] as const;
  const values: Record<string, number | undefined> = {};
  for (const f of fields) {
    const raw = String(form.get(f) ?? "").replace(/[,\s₹$]/g, "");
    if (!raw) continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return { status: "error", message: "Use positive numbers, or leave a box empty to turn that goal off." };
    if (f === "maxTradesPerDay" && !Number.isInteger(n)) return { status: "error", message: "Max trades a day has to be a whole number." };
    values[f] = n;
  }
  const saved = await saveGoals(account.id, values);
  if (!saved) return { status: "error", message: "Your goals couldn't be saved. Reload the page and try again." };
  refreshAll();
  return { status: "saved" };
}

/* Settings --------------------------------------------------------------- */

export type SettingsState = { status: "idle" } | { status: "saved"; message: string } | { status: "error"; message: string };

export async function saveAccountSettings(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const id = String(form.get("accountId") ?? "");
  const zone = String(form.get("displayZone") ?? "");
  const saved = await updateAccount(id, { name: String(form.get("name") ?? ""), displayZone: zone === "default" ? null : zone });
  if (!saved) return { status: "error", message: "Couldn't save. Check the name isn't empty, then try again." };
  refreshAll();
  return { status: "saved", message: "Saved" };
}

export async function addBrokerAccount(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const r = await addAccount({ name: String(form.get("name") ?? ""), connector: String(form.get("connector") ?? "") });
  if ("error" in r) return { status: "error", message: r.error };
  refreshAll();
  return { status: "saved", message: `Added ${r.name}. Pick it from the account switcher at the top to import or connect it.` };
}

export async function renameLabel(kind: "tags" | "mistakes", from: string, to: string): Promise<SettingsState> {
  if (!to.trim()) return { status: "error", message: "Type the new name." };
  const n = await relabel(kind, from, to);
  refreshAll();
  return { status: "saved", message: `Renamed on ${n} trade${n === 1 ? "" : "s"}.` };
}

export async function deleteLabel(kind: "tags" | "mistakes", name: string): Promise<SettingsState> {
  const n = await relabel(kind, name, null);
  refreshAll();
  return { status: "saved", message: `Removed from ${n} trade${n === 1 ? "" : "s"}.` };
}

/* Screenshots ------------------------------------------------------------ */

export type ShotUploadResult = { ok: true } | { ok: false; message: string };

/** One screenshot for a trade (`tradeKey`) or a journal day (`day`, active account). */
export async function uploadShot(form: FormData): Promise<ShotUploadResult> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose an image first." };
  const tradeKey = String(form.get("tradeKey") ?? "");
  const day = String(form.get("day") ?? "");
  let target: { tradeKey: string } | { accountId: string; day: string };
  if (tradeKey) target = { tradeKey };
  else {
    const { account } = await getActiveAccount();
    target = { accountId: account.id, day };
  }
  const r = await addShot(target, {
    bytes: new Uint8Array(await file.arrayBuffer()),
    width: Number(form.get("width")),
    height: Number(form.get("height")),
    caption: String(form.get("caption") ?? ""),
  });
  if ("error" in r) return { ok: false, message: r.error };
  refreshAll();
  return { ok: true };
}

export async function captionShot(id: string, caption: string) {
  await setShotCaption(id, caption);
  refreshAll();
}

export async function removeShot(id: string) {
  await deleteShot(id);
  refreshAll();
}
