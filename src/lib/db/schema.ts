/* Drizzle table definitions. Must match db/migrations/*.sql (the source of truth). */
import { bigint, boolean, customType, date, integer, jsonb, numeric, pgTable, primaryKey, smallint, text, timestamp } from "drizzle-orm/pg-core";
import type { OptionDetails } from "../domain/types.ts";

const bytea = customType<{ data: Buffer; driverData: string | Buffer }>({
  dataType: () => "bytea",
  toDriver: (v) => `\\x${v.toString("hex")}`,
  fromDriver: (v) => (Buffer.isBuffer(v) ? v : Buffer.from(String(v).replace(/^\\x/, ""), "hex")),
});
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });
const num = (name: string) => numeric(name, { mode: "number" });

export const appUser = pgTable("app_user", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const session = pgTable("session", {
  idHash: text("id_hash").primaryKey(),
  userId: text("user_id").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
  userAgent: text("user_agent"),
});

export const loginAttempt = pgTable("login_attempt", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  key: text("key").notNull(),
  at: ts("at").notNull().defaultNow(),
  ok: boolean("ok").notNull(),
});

export const brokerAccount = pgTable("broker_account", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  connector: text("connector").notNull(),
  currency: text("currency").notNull(),
  timeZone: text("time_zone").notNull(),
  displayZone: text("display_zone"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const brokerSecret = pgTable("broker_secret", {
  accountId: text("account_id").primaryKey(),
  keyVersion: smallint("key_version").notNull(),
  iv: bytea("iv").notNull(),
  ciphertext: bytea("ciphertext").notNull(),
  tag: bytea("tag").notNull(),
  expiresAt: ts("expires_at"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const importBatch = pgTable("import_batch", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  at: ts("at").notNull().defaultNow(),
  source: text("source").notNull(),
  fileName: text("file_name"),
  fillsFound: integer("fills_found").notNull(),
  fillsAdded: integer("fills_added").notNull(),
  duplicates: integer("duplicates").notNull(),
  warnings: text("warnings").array().notNull().default([]),
});

export const fill = pgTable("fill", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  brokerFillId: text("broker_fill_id").notNull(),
  orderId: text("order_id"),
  time: ts("time").notNull(),
  symbol: text("symbol").notNull(),
  instrument: text("instrument").notNull(),
  option: jsonb("option").$type<OptionDetails>(),
  side: text("side").notNull(),
  qty: num("qty").notNull(),
  price: num("price").notNull(),
  multiplier: num("multiplier").notNull(),
  fee: num("fee").notNull(),
  positionEffect: text("position_effect"),
  orderType: text("order_type"),
  leverage: num("leverage"),
  margin: num("margin"),
  source: text("source").notNull(),
  importId: text("import_id"),
});

export const cashEvent = pgTable("cash_event", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  brokerEventId: text("broker_event_id").notNull(),
  time: ts("time").notNull(),
  kind: text("kind").notNull(),
  symbol: text("symbol"),
  qty: num("qty"),
  amount: num("amount").notNull(),
  description: text("description").notNull().default(""),
});

export const tradeJournal = pgTable(
  "trade_journal",
  {
    accountId: text("account_id").notNull(),
    tradeKey: text("trade_key").notNull(),
    notes: text("notes").notNull().default(""),
    tags: text("tags").array().notNull().default([]),
    plannedStop: num("planned_stop"),
    plannedTarget: num("planned_target"),
    playbookId: text("playbook_id"),
    playbookChecks: text("playbook_checks").array().notNull().default([]),
    mistakes: text("mistakes").array().notNull().default([]),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.tradeKey] })],
);

export const screenshot = pgTable("screenshot", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  tradeKey: text("trade_key"),
  day: date("day", { mode: "string" }),
  mime: text("mime").notNull(),
  bytes: bytea("bytes").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  caption: text("caption").notNull().default(""),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const accountGoal = pgTable("account_goal", {
  accountId: text("account_id").primaryKey(),
  dailyMaxLoss: num("daily_max_loss"),
  maxLossPerTrade: num("max_loss_per_trade"),
  maxTradesPerDay: integer("max_trades_per_day"),
  dailyProfitGoal: num("daily_profit_goal"),
  monthlyGoal: num("monthly_goal"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const playbook = pgTable("playbook", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  criteria: jsonb("criteria").$type<{ id: string; text: string }[]>().notNull().default([]),
  archivedAt: ts("archived_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const tradingRule = pgTable("trading_rule", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  text: text("text").notNull(),
  position: integer("position").notNull().default(0),
  archivedAt: ts("archived_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const journalDay = pgTable(
  "journal_day",
  {
    accountId: text("account_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    plan: text("plan").notNull().default(""),
    review: text("review").notNull().default(""),
    rating: smallint("rating"),
    mood: text("mood"),
    followed: text("followed").array().notNull().default([]),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.day] })],
);

export const syncRun = pgTable("sync_run", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  startedAt: ts("started_at").notNull().defaultNow(),
  finishedAt: ts("finished_at"),
  status: text("status").notNull(),
  fillsAdded: integer("fills_added").notNull().default(0),
  error: text("error"),
});
