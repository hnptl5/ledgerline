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
  meta_data?: { order_type?: string };
}

export interface DeltaApiTx {
  id: string | number;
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

export function mapFill(f: DeltaApiFill, accountId: string): Omit<Fill, "id"> {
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
    price: Number(f.price),
    multiplier: Number(f.product?.contract_value ?? 1) || 1,
    fee: Number(f.commission) || 0,
    orderType: f.meta_data?.order_type,
    source: "api",
  };
}

/** `symbols` maps Delta product ids to symbols (from fills), for payments that only carry product_id. */
export function mapFunding(t: DeltaApiTx, accountId: string, symbols: Map<number, string> = new Map()): Omit<CashEvent, "id"> {
  const symbol = t.meta_data?.product_symbol ?? (t.product_id != null ? symbols.get(t.product_id) : undefined);
  return {
    accountId,
    brokerEventId: `tx_${t.id}`,
    time: new Date(t.created_at).toISOString(),
    kind: "funding",
    symbol,
    amount: Number(t.amount) || 0,
    description: `Funding${symbol ? ` ${symbol}` : ""}`,
  };
}

/** Delta India may report some products in USD. Never mix currencies into one account. */
export function currencyProblem(fills: DeltaApiFill[], accountCurrency: Currency): string | null {
  const other = [...new Set(fills.map(settlingAsset).filter((s): s is string => !!s && s !== accountCurrency))];
  return other.length ? `Delta reported fills settled in ${other.join(", ")}, but this account is in ${accountCurrency}. Nothing was saved; use CSV import for now.` : null;
}
