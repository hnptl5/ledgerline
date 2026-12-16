import "server-only";
/*
 * The data functions screens call. Each one resolves the signed-in user
 * (redirecting to /login if none) and runs the user-scoped query in ./repo.ts.
 */
import { requireUser } from "../auth/session";
import { forUser, type UserStore } from "./repo";

export type { JournaledTrade, TradeFilter } from "./repo";

async function store(): Promise<UserStore> {
  return forUser((await requireUser()).id);
}

type Fn<K extends keyof UserStore> = UserStore[K];
const wrap =
  <K extends keyof UserStore>(k: K) =>
  async (...args: Parameters<Fn<K>>): Promise<Awaited<ReturnType<Fn<K>>>> =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ((await store())[k] as any)(...args);

export const listAccounts = wrap("listAccounts");
export const getAccount = wrap("getAccount");
export const listTrades = wrap("listTrades");
export const unmatchedFunding = wrap("unmatchedFunding");
export const getTrade = wrap("getTrade");
export const listTags = wrap("listTags");
export const listShots = wrap("listShots");
export const shotCountsByDay = wrap("shotCountsByDay");
export const addShot = wrap("addShot");
export const setShotCaption = wrap("setShotCaption");
export const deleteShot = wrap("deleteShot");
export const updateAccount = wrap("updateAccount");
export const addAccount = wrap("addAccount");
export const listLabels = wrap("listLabels");
export const relabel = wrap("relabel");
export const getGoals = wrap("getGoals");
export const saveGoals = wrap("saveGoals");
export const listMistakes = wrap("listMistakes");
export const bulkUpdate = wrap("bulkUpdate");
export const updateJournal = wrap("updateJournal");
export const importCsvFile = wrap("importCsvFile");
export const listImports = wrap("listImports");
export const setDeltaKey = wrap("setDeltaKey");
export const removeBrokerKey = wrap("removeBrokerKey");
export const connection = wrap("connection");
export const hasSampleData = wrap("hasSampleData");
export const getJournalDay = wrap("getJournalDay");
export const listPlaybooks = wrap("listPlaybooks");
export const getPlaybook = wrap("getPlaybook");
export const createPlaybook = wrap("createPlaybook");
export const updatePlaybook = wrap("updatePlaybook");
export const archivePlaybook = wrap("archivePlaybook");
export const listJournalDays = wrap("listJournalDays");
export const saveJournalDay = wrap("saveJournalDay");
export const listRules = wrap("listRules");
export const addRule = wrap("addRule");
export const archiveRule = wrap("archiveRule");
export const clearSampleData = wrap("clearSampleData");
