/*
 * Broker-agnostic domain model. Every connector turns its broker's data into
 * Fills (and CashEvents); the grouping engine turns fills into Trades.
 * Pure types only: shared by the server data layer, importers and tests.
 */

export type Currency = "INR" | "USD";

/** Which plug-in connector feeds an account. Add a value per new broker. */
export type ConnectorId = "delta_india" | "schwab" | "tos_csv" | "robinhood_csv";

export type InstrumentType = "future" | "perpetual" | "option" | "stock";

export type Side = "buy" | "sell";

export interface BrokerAccount {
  id: string;
  name: string;
  connector: ConnectorId;
  currency: Currency;
  /** IANA zone the broker's own timestamps are written in, e.g. Asia/Kolkata. */
  timeZone: string;
  /** Zone chosen for showing times; unset = the broker's default. */
  displayZone?: string;
  createdAt: string;
}

export interface OptionDetails {
  underlying: string;
  expiry: string; // YYYY-MM-DD
  strike: number;
  right: "call" | "put";
}

export interface Fill {
  id: string;
  accountId: string;
  /** The broker's own id for this fill, or a stable hash of its fields. Unique per account. */
  brokerFillId: string;
  orderId?: string;
  time: string; // ISO 8601 UTC
  /** Stable instrument key, e.g. "SPY 2026-12-12 731 C" or "BTCUSD". */
  symbol: string;
  instrument: InstrumentType;
  option?: OptionDetails;
  side: Side;
  qty: number; // always positive, in contracts or shares
  price: number;
  /** Units of underlying per 1 qty: 100 for US options, 0.001 for BTCUSD. */
  multiplier: number;
  fee: number; // account currency; positive = paid, negative = rebate received
  /** "open" / "close" if the broker says so (thinkorswim does). */
  positionEffect?: "open" | "close";
  orderType?: string;
  /** Delta: leverage on the order. */
  leverage?: number;
  /** Delta: margin held on the whole position right after this fill, in the account's currency. */
  margin?: number;
  source: "csv" | "api" | "seed";
}

/** Money in or out that isn't a fill: funding, expiry, assignment, adjustments. */
export interface CashEvent {
  id: string;
  accountId: string;
  brokerEventId: string;
  time: string;
  kind: "funding" | "expiration" | "assignment" | "exercise" | "fee" | "other";
  symbol?: string;
  /** For expirations: contracts removed (signed like a fill: + was long). */
  qty?: number;
  amount: number; // signed, account currency
  description: string;
}

export type TradeSide = "long" | "short";

export interface Trade {
  id: string;
  accountId: string;
  symbol: string;
  instrument: InstrumentType;
  option?: OptionDetails;
  side: TradeSide;
  openedAt: string;
  closedAt?: string; // undefined while open
  /** Largest absolute position held during the trade. */
  maxQty: number;
  /** Units of underlying per 1 qty, from the opening fill (100 for US options). */
  multiplier: number;
  avgEntry: number;
  avgExit?: number;
  grossPnl: number;
  fees: number;
  /** Perpetual funding while the trade was open: + received, − paid. */
  funding: number;
  /** grossPnl − fees + funding */
  netPnl: number;
  fillIds: string[];
  closedByExpiry: boolean;
  /** Delta: the most margin the position held (your own money in it), account currency. */
  margin?: number;
  /** Delta: leverage when that margin was held. */
  leverage?: number;
  /** While open: units still held (positive; direction is `side`). */
  openQty?: number;
  /** While open: cash flow so far before fees (+ received, − paid), in the account's currency. */
  openCash?: number;
}

/** What the user adds on top of a trade. Kept apart so regrouping never loses it. */
export interface TradeJournal {
  tradeKey: string; // stable key: accountId + symbol + openedAt
  notes: string;
  tags: string[];
  plannedStop?: number;
  plannedTarget?: number;
  playbookId?: string;
  /** Ids of the playbook's criteria this trade met. */
  playbookChecks: string[];
  mistakes: string[];
}

/** Offered on every trade; the user can add their own. */
export const COMMON_MISTAKES = [
  "Chased the entry",
  "No stop",
  "Moved my stop",
  "Position too big",
  "Exited too early",
  "Held a loser too long",
  "Revenge trade",
  "FOMO",
  "Overtraded",
  "Not in my plan",
] as const;

export interface Playbook {
  id: string;
  name: string;
  description: string;
  criteria: { id: string; text: string }[];
}

export const MOODS = ["calm", "focused", "tired", "anxious", "frustrated", "overconfident", "impatient"] as const;
export type Mood = (typeof MOODS)[number];

/** A screenshot's details; the image itself is served from /api/shots/[id]. */
export interface Screenshot {
  id: string;
  width: number;
  height: number;
  caption: string;
  createdAt: string;
}

export interface TradingRule {
  id: string;
  text: string;
}

/** One trading day's journal for one account. `day` is YYYY-MM-DD in the account's display zone. */
export interface JournalDay {
  day: string;
  plan: string;
  review: string;
  rating?: number; // 1..5, how well you followed your process
  mood?: Mood;
  followed: string[]; // rule ids ticked
  updatedAt?: string;
}

export interface ImportBatch {
  id: string;
  accountId: string;
  at: string;
  source: "csv" | "api";
  fileName?: string;
  fillsFound: number;
  fillsAdded: number;
  duplicates: number;
  warnings: string[];
}
