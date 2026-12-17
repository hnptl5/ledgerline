/* Delta API objects → our Fill / CashEvent. Field names from docs.delta.exchange examples. */
import type { CashEvent, Currency, Fill } from "../../domain/types.ts";
import { classify, normaliseFillId } from "./instrument.ts";

export interface DeltaApiFill {
  id: string | number;
  size: string | number;
  price: string;
  commission: string;
  created_at: string;
  side: "buy" | "sell";
  order_id?: string | number;
  product_symbol: string;
  product_id?: number;
  fill_type?: string;
  settling_asset_symbol?: string;
  product?: { contract_type?: string; contract_value?: string | number; settling_asset?: { symbol?: string } };
  meta_data?: { order_type?: string; leverage?: string | number; new_position?: { margin?: string | number; size?: number | string } };
}

export interface DeltaApiTx {
  /** Delta sends `uuid`; `id` kept in case older responses use it. */
  uuid?: string;
  id?: string | number;
  amount: string;
  transaction_type: string;
  asset_symbol?: string | number;
  product_id?: number;
  created_at: string;
  meta_data?: { product_symbol?: string };
}

export function settlingAsset(f: DeltaApiFill): string | undefined {
  return f.settling_asset_symbol ?? f.product?.settling_asset?.symbol;
}

/**
 * Delta India's API reports prices, fees and funding in USD, while its app,
 * wallet and CSV show INR at a fixed rate. Checked against a real CSV: every
 * price and fee was exactly the API value × 85. Sync also re-checks this
 * against fills already imported from CSV and stops if it ever drifts.
 */
export const DELTA_INR_PER_USD = 85;

/** Multiplier from a Delta asset to the account currency, or null if we can't convert. */
export function conversionRate(asset: string | undefined, to: Currency): number | null {
  if (!asset || asset === to) return 1;
  if (asset === "USD" && to === "INR") return DELTA_INR_PER_USD;
  return null;
}

const conv = (v: unknown, rate: number) => Math.round((Number(v) || 0) * rate * 1e8) / 1e8;

export function mapFill(f: DeltaApiFill, accountId: string, rate = 1): Omit<Fill, "id"> {
  const { instrument, option } = classify(f.product_symbol, f.product?.contract_type);
  const qty = Math.abs(Number(f.size));
  return {
    accountId,
    brokerFillId: normaliseFillId(f.id),
    orderId: f.order_id != null ? String(f.order_id) : undefined,
    time: new Date(f.created_at).toISOString(),
    symbol: f.product_symbol,
    instrument,
    option,
    side: f.side,
    qty,
    price: conv(f.price, rate),
    multiplier: Number(f.product?.contract_value ?? 1) || 1,
    fee: conv(f.commission, rate),
    orderType: f.meta_data?.order_type,
    ...marginOf(f, rate),
    source: "api",
  };
}

/** Leverage on the order and margin left on the position after the fill (converted), when Delta reports them. */
export function marginOf(f: DeltaApiFill, rate = 1): { leverage?: number; margin?: number } {
  const lev = Number(f.meta_data?.leverage);
  const m = Number(f.meta_data?.new_position?.margin);
  return {
    leverage: Number.isFinite(lev) && lev > 0 ? lev : undefined,
    margin: Number.isFinite(m) && Math.abs(m) > 0 ? conv(Math.abs(m), rate) : undefined,
  };
}

/** Stable id for a wallet transaction; never the same for two different payments. */
export function txId(t: DeltaApiTx): string {
  if (t.uuid) return `tx_${t.uuid}`;
  if (t.id != null) return `tx_${t.id}`;
  return `tx_${t.created_at}_${t.product_id ?? ""}_${t.amount}`;
}

/** `symbols` maps Delta product ids to symbols (from fills), for payments that only carry product_id. */
export function mapFunding(t: DeltaApiTx, accountId: string, symbols: Map<number, string> = new Map(), rate = 1): Omit<CashEvent, "id"> {
  const symbol = t.meta_data?.product_symbol ?? (t.product_id != null ? symbols.get(t.product_id) : undefined);
  return {
    accountId,
    brokerEventId: txId(t),
    time: new Date(t.created_at).toISOString(),
    kind: "funding",
    symbol,
    amount: conv(t.amount, rate),
    description: `Funding${symbol ? ` ${symbol}` : ""}`,
  };
}

/** Never mix currencies into one account: anything we can't convert stops the sync. */
export function currencyProblem(fills: DeltaApiFill[], accountCurrency: Currency): string | null {
  const other = [...new Set(fills.map(settlingAsset).filter((s): s is string => conversionRate(s, accountCurrency) === null))];
  return other.length ? `Delta reported fills settled in ${other.join(", ")}, which can't be converted to ${accountCurrency}. Nothing was saved; use CSV import for now.` : null;
}
