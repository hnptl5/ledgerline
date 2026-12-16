import type { ReactNode } from "react";
import { Card, PnL } from "@/components/ui/display";
import { formatMoney, type Currency } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { ReportRow } from "@/lib/domain/reports";

/*
 * One breakdown as a table. The bar beside Net P&L is decoration (aria-hidden):
 * it grows left for a loss and right for a profit from a centre line, so the
 * sign reads from position as well as colour, and the signed number is always shown.
 */
export function Breakdown({
  title,
  note,
  group,
  rows,
  currency,
  empty,
}: {
  title: string;
  note?: string;
  group: string;
  rows: ReportRow[];
  currency: Currency;
  empty?: ReactNode;
}) {
  const max = Math.max(...rows.map((r) => Math.abs(r.net)), 0) || 1;
  return (
    <Card className="flex flex-col gap-1 p-0 md:p-0">
      <div className="flex items-baseline justify-between gap-2 px-4 pt-4 md:px-5">
        <h2 className="text-lg text-fg">{title}</h2>
        {note && <span className="text-xs text-subtle">{note}</span>}
      </div>
      {rows.length === 0 ? (
        <p className="px-4 pb-6 pt-4 text-sm text-muted md:px-5">{empty ?? "No closed trades in this range."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-sm">
            <caption className="sr-only">
              {title}: trades, win rate, net P&L, average per trade and fees in each group
            </caption>
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-border">
                <th scope="col" className="px-4 py-3 font-medium md:pl-5">{group}</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Trades</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Win rate</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Net P&L</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Avg / trade</th>
                <th scope="col" className="px-4 py-3 text-right font-medium md:pr-5">Fees</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const w = (Math.abs(r.net) / max) * 50;
                return (
                  <tr key={r.key} className="border-b border-border last:border-0">
                    <th scope="row" className="max-w-[12rem] truncate px-4 py-2.5 text-left font-medium text-fg md:pl-5">
                      {r.label}
                    </th>
                    <td className="px-4 py-2.5 text-right num text-muted">{r.trades}</td>
                    <td className="px-4 py-2.5 text-right num text-muted">{r.winRate == null ? "—" : `${Math.round(r.winRate * 100)}%`}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-3">
                        <span aria-hidden className="relative hidden h-2 w-20 shrink-0 sm:block">
                          <span className="absolute inset-y-0 left-1/2 w-px bg-border-input" />
                          <span
                            className={cn("absolute inset-y-0 rounded-sm", r.net >= 0 ? "left-1/2 bg-profit" : "right-1/2 bg-loss")}
                            style={{ width: `${w}%` }}
                          />
                        </span>
                        <PnL amount={r.net} currency={currency} />
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right"><PnL amount={r.avg} currency={currency} /></td>
                    <td className="px-4 py-2.5 text-right num text-muted md:pr-5">{formatMoney(r.fees, currency)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
