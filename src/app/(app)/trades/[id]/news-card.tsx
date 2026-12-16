import { ExternalLink } from "lucide-react";
import { Card } from "@/components/ui/display";
import { fmtDateTime, zoneLabel } from "@/lib/display";
import { addDays } from "@/lib/market/finnhub";
import { companyNews } from "@/lib/market/finnhub-cached";

const nyDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

/**
 * Headlines about the company from the day before the trade opened to the day
 * it closed (at most a week), so the journal has the news that was moving it.
 * Hidden when Finnhub has nothing or isn't set up.
 */
export async function NewsCard({ symbol, openedAt, closedAt, zone }: { symbol: string; openedAt: string; closedAt?: string; zone: string }) {
  const from = addDays(nyDay(openedAt), -1);
  const end = nyDay(closedAt ?? new Date().toISOString());
  const cap = addDays(from, 7);
  const news = await companyNews(symbol, from, end < cap ? end : cap);
  if (!news?.length) return null;
  return (
    <Card className="flex flex-col gap-1 p-0 md:p-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4 md:px-5">
        <h2 className="text-lg text-fg">News around this trade</h2>
        <span className="text-xs text-subtle">{symbol} · from Finnhub</span>
      </div>
      <ul>
        {news.map((n) => (
          <li key={n.url} className="border-t border-border first:border-0">
            <a
              href={n.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="flex items-start justify-between gap-3 px-4 py-3 hover:bg-surface-raised md:px-5"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm text-fg">{n.headline}</span>
                <span className="text-xs text-muted num">
                  {n.source && `${n.source} · `}
                  {fmtDateTime(new Date(n.at).toISOString(), zone)} {zoneLabel(zone)}
                </span>
              </span>
              <ExternalLink aria-label="Opens in a new tab" className="mt-0.5 size-4 shrink-0 text-subtle" />
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );
}
