import { Card } from "@/components/ui/display";
import { PriceChart } from "@/components/ui/price-chart";
import { conversionRate } from "@/lib/brokers/delta/mapping";
import { chartWindow } from "@/lib/market/candles";
import { deltaCandles } from "@/lib/market/delta-candles";
import type { BrokerAccount, Fill, Trade, TradeJournal } from "@/lib/domain/types";
import { priceForPnl } from "@/lib/domain/live";

function Frame({ children, note }: { children: React.ReactNode; note?: string }) {
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg text-fg">Price chart</h2>
        {note && <span className="text-xs text-subtle">{note}</span>}
      </div>
      {children}
    </Card>
  );
}

/** Candles around the trade from the broker's public market data. */
export async function ChartCard({
  account,
  trade,
  journal,
  fills,
  zone,
}: {
  account: BrokerAccount;
  trade: Trade;
  journal: TradeJournal;
  fills: Fill[];
  zone: string;
}) {
  if (account.connector !== "delta_india") {
    return (
      <Frame>
        <p className="text-sm text-muted">
          {account.connector === "robinhood_csv"
            ? "Price charts for Robinhood trades aren't available yet."
            : "Option charts need Schwab's market data, which comes with Schwab sync once your developer access is approved."}
        </p>
      </Frame>
    );
  }
  const rate = conversionRate("USD", account.currency);
  const opened = Date.parse(trade.openedAt);
  const closed = trade.closedAt ? Date.parse(trade.closedAt) : undefined;
  const w = chartWindow(opened, closed, Date.now());
  let candles;
  try {
    candles = rate ? await deltaCandles(trade.symbol, w.resolution, w.start, w.end, rate) : [];
  } catch {
    return (
      <Frame>
        <p className="text-sm text-muted">Delta&apos;s price data didn&apos;t load just now. Reload the page to try again.</p>
      </Frame>
    );
  }
  if (candles.length < 2) {
    return (
      <Frame>
        <p className="text-sm text-muted">Delta has no price history for {trade.symbol} around this trade.</p>
      </Frame>
    );
  }
  const note = `${w.resolution} bars · Delta India last price${trade.closedAt ? "" : ", live"}${account.currency === "INR" ? ", shown in ₹ at ×85" : ""}`;
  return (
    <Frame note={note}>
      <PriceChart
        candles={candles}
        seconds={w.seconds}
        fills={fills.map((f) => ({ time: Date.parse(f.time), side: f.side, qty: f.qty, price: f.price }))}
        openedAt={opened}
        closedAt={closed}
        stop={journal.plannedStop != null ? priceForPnl(trade.side, trade.avgEntry, trade.maxQty, trade.multiplier, -journal.plannedStop) : undefined}
        target={journal.plannedTarget != null ? priceForPnl(trade.side, trade.avgEntry, trade.maxQty, trade.multiplier, journal.plannedTarget) : undefined}
        multiplier={trade.multiplier || 1}
        currency={account.currency}
        zone={zone}
        symbol={trade.symbol}
        live={!trade.closedAt && rate ? { rate } : undefined}
      />
    </Frame>
  );
}
