/*
 * Integration tests against the database in DATABASE_URL. They create throwaway
 * users (emails under example.test) and delete them, with everything they own, at the end.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { NEW_ACCOUNT_BROKERS } from "../domain/zones.ts";

const hasDb = !!process.env.DATABASE_URL;
const opts = { skip: hasDb ? false : "DATABASE_URL not set" };

const fixture = readFileSync(new URL("../importers/__fixtures__/tos-sample.csv", import.meta.url), "utf8");
const run = randomUUID().slice(0, 8);
let users: typeof import("../auth/users.ts");
let repo: typeof import("./repo.ts");
let a = "", b = "";

before(async () => {
  if (!hasDb) return;
  users = await import("../auth/users.ts");
  repo = await import("./repo.ts");
  const ra = await users.createOwner(`a-${run}@example.test`, "test-password-aaaa", { allowAdditional: true, seed: false });
  const rb = await users.createOwner(`b-${run}@example.test`, "test-password-bbbb", { allowAdditional: true, seed: false });
  assert.ok(ra.ok && rb.ok);
  a = ra.userId;
  b = rb.userId;
});

after(async () => {
  if (!hasDb) return;
  for (const id of [a, b]) if (id) await users.deleteUser(id);
});

test("second user sees nothing of the first user's data", opts, async () => {
  const A = repo.forUser(a), B = repo.forUser(b);
  const tos = (await A.listAccounts()).find((x) => x.connector === "schwab")!;
  const batch = await A.importCsvFile(tos.id, "sample.csv", fixture);
  assert.equal(batch.fillsAdded, 5);

  const trades = await A.listTrades(tos.id);
  assert.ok(trades.length > 0);
  await A.updateJournal(trades[0].journal.tradeKey, { notes: "mine", tags: ["x"] });

  assert.equal(await B.getAccount(tos.id), undefined);
  assert.deepEqual(await B.listTrades(tos.id), []);
  assert.equal(await B.getTrade(tos.id, trades[0].id), undefined);
  assert.deepEqual(await B.listImports(tos.id), []);
  assert.deepEqual(await B.listTags(tos.id), []);
  assert.equal(await B.updateJournal(trades[0].journal.tradeKey, { notes: "hijack" }), undefined);
  assert.equal(await B.clearSampleData(tos.id), 0);
  await assert.rejects(B.importCsvFile(tos.id, "x.csv", fixture));
  assert.equal((await B.listAccounts()).some((x) => x.id === tos.id), false);

  const again = await A.getTrade(tos.id, trades[0].id);
  assert.equal(again?.trade.journal.notes, "mine");
});

test("importing the same file twice adds nothing", opts, async () => {
  const A = repo.forUser(a);
  const tos = (await A.listAccounts()).find((x) => x.connector === "schwab")!;
  const batch = await A.importCsvFile(tos.id, "sample.csv", fixture);
  assert.equal(batch.fillsAdded, 0);
  assert.equal(batch.duplicates, 5);
});

test("sign-up is closed once an owner exists", opts, async () => {
  const r = await users.createOwner(`c-${run}@example.test`, "test-password-cccc");
  assert.equal(r.ok, false);
});

test("login locks after 5 wrong passwords", opts, async () => {
  const ip = `test-${run}`;
  for (let i = 0; i < 5; i++) {
    const r = await users.verifyLogin(`a-${run}@example.test`, "wrong-password", ip);
    assert.equal(r.ok, false);
  }
  const r = await users.verifyLogin(`a-${run}@example.test`, "test-password-aaaa", ip);
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.limited, true);
});

test("sessions: valid token finds the user, deleted token doesn't", opts, async () => {
  const { token } = await users.createSessionRow(a, "test");
  assert.equal((await users.findSessionUser(token))?.id, a);
  await users.deleteSessionRow(token);
  assert.equal(await users.findSessionUser(token), null);
});

test("daily journal: owner only, own rules only, real dates only", opts, async () => {
  const A = repo.forUser(a), B = repo.forUser(b);
  const acc = (await A.listAccounts())[0];
  const r1 = (await A.addRule("  Wait for the first 15 minutes  "))!;
  const r2 = (await A.addRule("Max 3 trades a day"))!;
  const foreign = (await B.addRule("someone else's rule"))!;
  assert.equal(r1.text, "Wait for the first 15 minutes");
  assert.deepEqual((await A.listRules()).map((r) => r.id), [r1.id, r2.id]);
  assert.equal(await A.addRule("   "), undefined);

  const saved = await A.saveJournalDay(acc.id, "2026-12-14", { plan: "only A+ setups", review: "ok", rating: 4, mood: "calm", followed: [r1.id, foreign.id, r1.id] });
  assert.deepEqual(saved?.followed, [r1.id], "foreign and repeated rule ids dropped");
  assert.equal((await A.getJournalDay(acc.id, "2026-12-14"))?.plan, "only A+ setups");

  const bad = await A.saveJournalDay(acc.id, "2026-12-14", { plan: "", review: "", rating: 9, mood: "ecstatic", followed: [] });
  assert.equal(bad?.rating, undefined);
  assert.equal(bad?.mood, undefined);
  assert.equal(await A.saveJournalDay(acc.id, "2026-02-30", { plan: "x", review: "", followed: [] }), undefined);

  assert.equal(await B.getJournalDay(acc.id, "2026-12-14"), undefined);
  assert.equal(await B.saveJournalDay(acc.id, "2026-12-15", { plan: "x", review: "", followed: [] }), undefined);
  assert.deepEqual(await B.listJournalDays(acc.id, "2026-01-01", "2026-12-31"), []);
  assert.equal(await B.archiveRule(r1.id), false, "can't archive another user's rule");

  assert.equal(await A.archiveRule(r2.id), true);
  assert.deepEqual((await A.listRules()).map((r) => r.id), [r1.id]);
  assert.equal((await A.listJournalDays(acc.id, "2026-12-01", "2026-12-31")).length, 1);
});

test("playbooks: owner only, criteria keep ids, trades link only to own playbook", opts, async () => {
  const A = repo.forUser(a), B = repo.forUser(b);
  const pb = (await A.createPlaybook({ name: "  Opening range  breakout ", description: "first 15m", criteria: [{ text: "Above VWAP" }, { text: " " }, { text: "Volume > 2x" }] }))!;
  assert.equal(pb.name, "Opening range breakout");
  assert.equal(pb.criteria.length, 2);
  const [c1, c2] = pb.criteria;
  const edited = (await A.updatePlaybook(pb.id, { name: "ORB", description: "", criteria: [{ id: c2.id, text: "Volume > 3x" }, { text: "Clean break" }] }))!;
  assert.equal(edited.criteria[0].id, c2.id, "edited criterion keeps its id");
  assert.equal(edited.criteria.length, 2);
  assert.equal(await A.createPlaybook({ name: "  ", description: "", criteria: [] }), undefined);

  assert.equal(await B.getPlaybook(pb.id), undefined);
  assert.equal(await B.updatePlaybook(pb.id, { name: "hijack", description: "", criteria: [] }), undefined);
  assert.equal(await B.archivePlaybook(pb.id), false);
  assert.deepEqual(await B.listPlaybooks(), []);

  const tos = (await A.listAccounts()).find((x) => x.connector === "schwab")!;
  const t = (await A.listTrades(tos.id))[0];
  const j = await A.updateJournal(t.journal.tradeKey, { playbookId: pb.id, playbookChecks: [c2.id, c1.id, "c_bogus"] });
  assert.equal(j?.playbookId, pb.id);
  assert.deepEqual(j?.playbookChecks, [c2.id], "only this playbook's current criteria");

  const theirs = (await B.createPlaybook({ name: "B's setup", description: "", criteria: [] }))!;
  assert.equal(await A.updateJournal(t.journal.tradeKey, { playbookId: theirs.id, playbookChecks: [] }), undefined, "can't link to another user's playbook");

  const cleared = await A.updateJournal(t.journal.tradeKey, { playbookId: undefined, playbookChecks: [] });
  assert.equal(cleared?.playbookId, undefined);

  assert.equal(await A.archivePlaybook(pb.id), true);
  assert.deepEqual(await A.listPlaybooks(), []);
  assert.equal((await A.getPlaybook(pb.id))?.name, "ORB", "archived playbook still readable for old trades");
  assert.deepEqual((await A.listPlaybooks(true)).map((p) => p.name).sort(), ["ORB"]);
  assert.deepEqual((await B.listPlaybooks(true)).map((p) => p.name), ["B's setup"]);
});

test("bulk tag, mistake and playbook; filters by side, playbook and mistake; other users can't", opts, async () => {
  const A = repo.forUser(a), B = repo.forUser(b);
  const tos = (await A.listAccounts()).find((x) => x.connector === "schwab")!;
  const trades = await A.listTrades(tos.id);
  const keys = trades.map((t) => t.journal.tradeKey);
  assert.ok(keys.length >= 2);

  assert.equal(await A.bulkUpdate(keys, { addTag: "  bulk  tag " }), keys.length);
  assert.equal(await A.bulkUpdate(keys, { addTag: "bulk tag" }), 0, "already tagged: nothing to change");
  const tagged = await A.listTrades(tos.id, { tag: "bulk tag" });
  assert.equal(tagged.length, keys.length);
  assert.ok(tagged.some((t) => t.journal.notes === "mine"), "bulk keeps existing notes");

  assert.equal(await A.bulkUpdate([keys[0]], { addMistake: "Chased the entry" }), 1);
  assert.deepEqual((await A.listTrades(tos.id, { mistake: "Chased the entry" })).map((t) => t.journal.tradeKey), [keys[0]]);
  assert.deepEqual(await A.listMistakes(tos.id), ["Chased the entry"]);

  const pb = (await A.createPlaybook({ name: "Bulk setup", description: "", criteria: [] }))!;
  assert.equal(await A.bulkUpdate(keys.slice(0, 2), { playbookId: pb.id }), 2);
  assert.equal((await A.listTrades(tos.id, { playbook: pb.id })).length, 2);
  assert.equal((await A.listTrades(tos.id, { playbook: "none" })).length, keys.length - 2);
  assert.equal(await A.bulkUpdate(keys.slice(0, 1), { playbookId: null }), 1);

  const side = trades[0].side;
  assert.ok((await A.listTrades(tos.id, { side })).every((t) => t.side === side));

  assert.equal(await B.bulkUpdate(keys, { addTag: "intruder" }), 0, "other user changes nothing");
  assert.equal((await A.listTrades(tos.id, { tag: "intruder" })).length, 0);
  assert.equal(await A.bulkUpdate(keys, { playbookId: (await B.createPlaybook({ name: "theirs", description: "", criteria: [] }))!.id }), 0);
});

test("goals: per account, owner only, bad values cleared", opts, async () => {
  const A = repo.forUser(a), B = repo.forUser(b);
  const acc = (await A.listAccounts())[0];
  assert.deepEqual(await A.getGoals(acc.id), {});
  const g = await A.saveGoals(acc.id, { dailyMaxLoss: 1000.456, maxTradesPerDay: 5, maxLossPerTrade: -3, monthlyGoal: Number.NaN });
  assert.deepEqual(g, { dailyMaxLoss: 1000.46, maxTradesPerDay: 5 });
  assert.equal(await B.saveGoals(acc.id, { dailyMaxLoss: 1 }), undefined);
  assert.deepEqual(await B.getGoals(acc.id), {});
  assert.deepEqual(await A.saveGoals(acc.id, {}), {}, "saving blanks turns goals off");
});

test("settings: rename account, display zone, add account, rename/merge/delete labels", opts, async () => {
  const A = repo.forUser(a), B = repo.forUser(b);
  const [acc] = await A.listAccounts();
  assert.equal((await A.updateAccount(acc.id, { name: "  Main   futures " }))!.name, "Main futures");
  assert.equal((await A.updateAccount(acc.id, { displayZone: "Europe/London" }))!.displayZone, "Europe/London");
  assert.equal(await A.updateAccount(acc.id, { displayZone: "Mars/Olympus" }), undefined, "unknown zone refused");
  assert.equal((await A.updateAccount(acc.id, { displayZone: null }))!.displayZone, undefined);
  assert.equal(await B.updateAccount(acc.id, { name: "taken" }), undefined, "other user refused");

  const added = await A.addAccount({ name: "Delta second", connector: "delta_india" });
  assert.ok("id" in added && added.currency === "INR");
  assert.deepEqual(await A.addAccount({ name: "delta SECOND", connector: "schwab" }), { error: "You already have an account with that name." });
  assert.ok("error" in (await A.addAccount({ name: "x", connector: "tos_csv" })), "only offered brokers");
  // Every broker offered in Settings must be accepted by the database too.
  for (const connector of Object.keys(NEW_ACCOUNT_BROKERS)) {
    const r = await A.addAccount({ name: `Offered ${connector}`, connector });
    assert.ok("id" in r, `can add a ${connector} account`);
  }
  assert.ok(!(await B.listAccounts()).some((x) => x.id === (added as { id: string }).id));

  const tos = (await A.listAccounts()).find((x) => x.connector === "schwab")!;
  const keys = (await A.listTrades(tos.id)).map((t) => t.journal.tradeKey).slice(0, 2);
  await A.updateJournal(keys[0], { tags: ["orb", "A+"] });
  await A.updateJournal(keys[1], { tags: ["ORB setup"] });
  assert.equal(await A.relabel("tags", "orb", "ORB setup"), 1);
  const after = await A.listTrades(tos.id);
  assert.deepEqual(after.find((t) => t.journal.tradeKey === keys[0])!.journal.tags, ["ORB setup", "A+"]);
  assert.ok((await A.listLabels("tags")).some((l) => l.name === "ORB setup" && l.trades >= 2));
  assert.equal(await B.relabel("tags", "ORB setup", null), 0, "other user changes nothing");
  assert.ok((await A.relabel("tags", "ORB setup", null)) >= 2);
  assert.ok(!(await A.listLabels("tags")).some((l) => l.name === "ORB setup"));
  assert.equal(after.find((t) => t.journal.tradeKey === keys[0])!.journal.notes, (await A.listTrades(tos.id)).find((t) => t.journal.tradeKey === keys[0])!.journal.notes, "notes kept");
});

test("screenshots: trade and day, owner only, type sniffed, limits", opts, async () => {
  const A = repo.forUser(a), B = repo.forUser(b);
  const tos = (await A.listAccounts()).find((x) => x.connector === "schwab")!;
  const key = (await A.listTrades(tos.id))[0].journal.tradeKey;
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

  const s1 = await A.addShot({ tradeKey: key }, { bytes: png, width: 800, height: 400, caption: " entry " });
  assert.ok("id" in s1 && s1.caption === "entry");
  assert.deepEqual(await A.addShot({ tradeKey: key }, { bytes: new TextEncoder().encode("<svg/>"), width: 1, height: 1 }), { error: "That file isn't a PNG, JPEG or WebP image." });
  assert.ok("error" in (await A.addShot({ tradeKey: key }, { bytes: png, width: 0, height: 5 })), "bad size refused");
  assert.ok("error" in (await B.addShot({ tradeKey: key }, { bytes: png, width: 1, height: 1 })), "other user can't attach to my trade");

  const day = await A.addShot({ accountId: tos.id, day: "2026-12-12" }, { bytes: png, width: 10, height: 10 });
  assert.ok("id" in day);
  assert.ok("error" in (await A.addShot({ accountId: tos.id, day: "2026-02-30" }, { bytes: png, width: 1, height: 1 })));
  assert.equal((await A.shotCountsByDay(tos.id, "2026-12-01", "2026-12-31")).get("2026-12-12"), 1);

  const id = (s1 as { id: string }).id;
  assert.equal((await A.listShots({ tradeKey: key })).length, 1);
  assert.deepEqual((await A.getShotImage(id))?.mime, "image/png");
  assert.deepEqual([...(await A.getShotImage(id))!.bytes], [...png], "bytes round-trip");
  assert.equal(await B.getShotImage(id), undefined, "other user can't read it");
  assert.equal(await B.setShotCaption(id, "x"), false);
  assert.equal(await B.deleteShot(id), false);
  assert.equal(await A.setShotCaption(id, "breakout"), true);
  assert.equal((await A.listShots({ tradeKey: key }))[0].caption, "breakout");
  assert.equal(await A.deleteShot(id), true);
  assert.equal((await A.listShots({ tradeKey: key })).length, 0);
});

test("Robinhood: a CSV skips trades the connector already brought in", opts, async () => {
  const { executionsToFills } = await import("../brokers/robinhood/executions.ts");
  const A = repo.forUser(a);
  const acc = await A.addAccount({ name: `RH ${run}`, connector: "robinhood_csv" });
  assert.ok("id" in acc);
  // Two of the sample report's fills, as the connector gives them (exact time, Robinhood id).
  const { fills } = executionsToFills(
    [
      { id: `x1-${run}`, symbol: "WIDG", side: "buy", qty: 2, price: 20, fee: 0, time: "2026-03-02T15:01:02.000Z" },
      { id: `x2-${run}`, symbol: "WIDG", side: "sell", qty: 2.5, price: 21, fee: 0.01, time: "2026-03-03T16:00:00.000Z" },
    ],
    acc.id,
  );
  assert.equal((await repo.saveFills(acc.id, { source: "api" }, { fills, events: [], warnings: [] })).fillsAdded, 2);
  const csv = readFileSync(new URL("../importers/__fixtures__/robinhood-sample.csv", import.meta.url), "utf8");
  const batch = await A.importCsvFile(acc.id, "rh.csv", csv);
  assert.equal(batch.fillsFound, 4, "6 fills in the report, 2 already here");
  assert.equal(batch.fillsAdded, 4);
  assert.ok(batch.warnings.some((w) => /2 trades were already here/.test(w)));
});
