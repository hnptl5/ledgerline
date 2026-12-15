export type Currency = "INR" | "USD";

const SYMBOL: Record<Currency, string> = { INR: "₹", USD: "$" };
const LOCALE: Record<Currency, string> = { INR: "en-IN", USD: "en-US" };

/** Money with currency symbol and a real minus sign. INR uses Indian grouping (1,23,456.78). */
export function formatMoney(
  amount: number,
  currency: Currency,
  opts: { sign?: boolean; decimals?: number } = {},
): string {
  const { sign = false, decimals = 2 } = opts;
  const abs = Math.abs(amount).toLocaleString(LOCALE[currency], {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const prefix = amount < 0 ? "−" : sign && amount > 0 ? "+" : "";
  return `${prefix}${SYMBOL[currency]}${abs}`;
}

export function formatPercent(value: number, decimals = 1): string {
  return `${(value * 100).toFixed(decimals)}%`;
}
