/* Delta symbols → our instrument model. Shared by the CSV importer and the API sync. */
import type { InstrumentType, OptionDetails } from "../../domain/types.ts";

const MONTHS: Record<string, string> = { JAN: "01", FEB: "02", MAR: "03", APR: "04", MAY: "05", JUN: "06", JUL: "07", AUG: "08", SEP: "09", OCT: "10", NOV: "11", DEC: "12" };

/** Delta fill ids appear with or without dashes; compare them in one form so CSV and API never double-count. */
export function normaliseFillId(id: string | number): string {
  return String(id).replace(/-/g, "").toLowerCase();
}

/**
 * contract_type from the API when we have it; otherwise read the symbol:
 *   BTCUSD           perpetual
 *   BTCUSD_27Mar26   dated future
 *   C-BTC-90000-310126 / P-BTC-…  option (strike, expiry DDMMYY)
 */
export function classify(symbol: string, contractType?: string): { instrument: InstrumentType; option?: OptionDetails } {
  const opt = /^([CP])-([A-Z0-9]+)-([\d.]+)-(\d{2})(\d{2})(\d{2})$/.exec(symbol);
  if (opt || contractType === "call_options" || contractType === "put_options") {
    if (opt) {
      const [, cp, underlying, strike, dd, mm, yy] = opt;
      return { instrument: "option", option: { underlying, strike: Number(strike), expiry: `20${yy}-${mm}-${dd}`, right: cp === "C" ? "call" : "put" } };
    }
    return { instrument: "option" };
  }
  if (contractType === "perpetual_futures") return { instrument: "perpetual" };
  if (contractType === "futures") return { instrument: "future" };
  if (/_\d{1,2}[A-Za-z]{3}\d{2}$/.test(symbol)) return { instrument: "future" };
  return { instrument: "perpetual" };
}

export { MONTHS };
