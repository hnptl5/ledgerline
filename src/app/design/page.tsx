import type { ReactNode } from "react";
import { Plus, RefreshCw, Trash2, Inbox, Link2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Checkbox, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { Badge, Card, PnL, Skeleton, StatTile, Tag } from "@/components/ui/display";
import { Banner, EmptyState, ErrorState } from "@/components/ui/feedback";
import { Dialog, DialogClose, Tabs, Tooltip } from "@/components/ui/overlay";
import { CalendarMonth } from "@/components/ui/calendar-month";
import { FileDrop } from "@/components/ui/file-drop";
import { LimitMeter } from "@/components/ui/limit-meter";

export const metadata = { title: "Design system · Ledgerline" };

/* All numbers on this page are made up for the showcase. */
const sampleDays = [
  { date: "2026-12-01", pnl: 84.1, trades: 3 },
  { date: "2026-12-02", pnl: -42.5, trades: 2 },
  { date: "2026-12-03", pnl: 0, trades: 1 },
  { date: "2026-12-04", pnl: 126.0, trades: 4 },
  { date: "2026-12-08", pnl: -15.25, trades: 1 },
  { date: "2026-12-09", pnl: 58.0, trades: 2 },
  { date: "2026-12-10", pnl: -96.4, trades: 3 },
  { date: "2026-12-11", pnl: 31.8, trades: 2 },
];

const sampleTrades = [
  { id: "t1", time: "12 Dec 10:04", symbol: "SPY 12 Dec 26 731 C", side: "Long", qty: 2, pnl: 64.0, status: "Win" },
  { id: "t2", time: "12 Dec 09:41", symbol: "SPY 12 Dec 26 728 P", side: "Long", qty: 1, pnl: -38.5, status: "Loss" },
  { id: "t3", time: "11 Dec 10:22", symbol: "NVDA 13 Dec 26 141 P (a very long symbol name to test truncation)", side: "Long", qty: 1, pnl: 12.0, status: "Win" },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={title} className="flex flex-col gap-4">
      <h2 id={title} className="text-lg text-fg">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function DesignPage() {
  return (
    <main id="content" className="mx-auto flex w-full max-w-[var(--ll-layout-content-max)] flex-col gap-10 px-4 py-8 md:px-6">
      <header className="flex flex-col gap-1">
        <p className="text-xs text-muted">Ledgerline</p>
        <h1 className="text-xl text-fg">Design system</h1>
        <p className="text-sm text-muted">Every primitive in every state. Built from tokens only.</p>
      </header>

      <Section title="Colour roles">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {[
            ["bg", "bg-bg"], ["surface", "bg-surface"], ["surface-raised", "bg-surface-raised"], ["border", "bg-border"],
            ["accent", "bg-accent"], ["profit", "bg-profit"], ["loss", "bg-loss"], ["warning", "bg-warning"],
          ].map(([name, cls]) => (
            <div key={name} className="flex flex-col gap-1">
              <span className={`h-12 rounded-md border border-border ${cls}`} />
              <span className="text-xs text-muted">{name}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Type">
        <Card className="flex flex-col gap-2">
          <p className="text-display">Display 36</p>
          <p className="text-xl">Title 28</p>
          <p className="text-lg">Heading 20</p>
          <p className="text-base">Body 16. Fast feedback on every trade.</p>
          <p className="text-sm text-muted">Small 14 muted. Supporting text and labels.</p>
          <p className="text-xs text-subtle">Caption 12 subtle.</p>
          <p className="num text-base">1,23,456.78 · 123,456.78 · 0.0010 BTC</p>
        </Card>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap items-center gap-3">
          <Button icon={<Plus aria-hidden className="size-4" />}>Add account</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger" icon={<Trash2 aria-hidden className="size-4" />}>Delete</Button>
          <Button loading>Syncing</Button>
          <Button disabled>Disabled</Button>
          <Button size="sm">Small</Button>
          <Button size="lg">Large</Button>
          <Tooltip content="Sync now">
            <IconButton label="Sync now" variant="secondary">
              <RefreshCw aria-hidden className="size-4" />
            </IconButton>
          </Tooltip>
        </div>
      </Section>

      <Section title="Forms">
        <div className="grid gap-4 md:grid-cols-3">
          <Input label="Planned stop" prefix="$" placeholder="0.00" inputMode="decimal" />
          <Input label="Delta API key" hint="Read Data permission only. Never Trading." placeholder="Paste your key" />
          <Input label="Risk per trade" suffix="%" defaultValue="12" error="Must be 5% or less" />
          <Select
            label="Account"
            options={[
              { value: "delta", label: "Delta India · INR" },
              { value: "tos", label: "thinkorswim · USD" },
            ]}
          />
          <Input label="Read-only" readOnly defaultValue="api.india.delta.exchange" />
          <Input label="Disabled" disabled placeholder="Not available" />
          <div className="md:col-span-2">
            <Textarea label="What went well today?" placeholder="Wrote my plan before the open…" />
          </div>
          <div className="flex flex-col gap-3">
            <Checkbox label="Waited for the 9 EMA cross" defaultChecked />
            <Checkbox label="Mixed selection" checked="indeterminate" />
            <Checkbox label="Disabled rule" disabled />
            <Switch label="Auto-sync every 15 minutes" defaultChecked />
            <Switch label="Disabled switch" disabled />
          </div>
        </div>
      </Section>

      <Section title="Stats and P&L">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <StatTile label="Net P&L" value={<PnL amount={1284.5} currency="USD" size="inherit" />} hint="41 trades" />
          <StatTile label="Net P&L (Delta)" value={<PnL amount={-4512} currency="INR" size="inherit" />} hint="12 trades" />
          <StatTile label="Win rate" value="58.5%" hint="24 of 41" />
          <StatTile label="Profit factor" loading />
          <StatTile label="Expectancy" empty />
        </div>
      </Section>

      <Section title="Limits and goals">
        <Card className="grid gap-5 sm:grid-cols-2">
          <LimitMeter currency="INR" check={{ kind: "dailyMaxLoss", label: "Daily max loss", limit: 2000, value: 600, status: "ok" }} />
          <LimitMeter currency="INR" check={{ kind: "maxLossPerTrade", label: "Max loss per trade", limit: 500, value: 430, status: "near" }} />
          <LimitMeter currency="INR" check={{ kind: "maxTradesPerDay", label: "Max trades a day", limit: 5, value: 7, status: "broken" }} />
          <LimitMeter currency="INR" check={{ kind: "dailyProfitGoal", label: "Daily profit goal", limit: 1500, value: 1820, status: "reached" }} />
        </Card>
      </Section>

      <Section title="Badges and tags">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="profit">Win</Badge>
          <Badge tone="loss">Loss</Badge>
          <Badge tone="warning">Open</Badge>
          <Badge tone="accent">0DTE</Badge>
          <Badge>Single</Badge>
          <Badge tone="outline">Stop exit</Badge>
          <Tag name="EMA first hour" />
          <Tag name="Chased the entry" />
          <Tag name="A really long tag name that keeps going and going" />
        </div>
      </Section>

      <Section title="Table">
        <Card className="overflow-x-auto p-0 md:p-0">
          <table className="w-full min-w-[40rem] text-sm">
            <caption className="sr-only">Sample trades</caption>
            <thead className="text-left text-xs text-muted">
              <tr className="border-b border-border">
                <th scope="col" className="px-4 py-3 font-medium">Opened</th>
                <th scope="col" className="px-4 py-3 font-medium">Symbol</th>
                <th scope="col" className="px-4 py-3 font-medium">Side</th>
                <th scope="col" className="px-4 py-3 text-right font-medium" aria-sort="none">Qty</th>
                <th scope="col" className="px-4 py-3 text-right font-medium" aria-sort="descending">Net P&L</th>
                <th scope="col" className="px-4 py-3 font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {sampleTrades.map((t) => (
                <tr key={t.id} className="border-b border-border last:border-0 hover:bg-surface-raised">
                  <td className="whitespace-nowrap px-4 py-3 text-muted num">{t.time}</td>
                  <td className="max-w-64 px-4 py-3">
                    <a href="#" className="block truncate text-fg hover:text-accent" title={t.symbol}>
                      {t.symbol}
                    </a>
                  </td>
                  <td className="px-4 py-3">{t.side}</td>
                  <td className="px-4 py-3 text-right num">{t.qty}</td>
                  <td className="px-4 py-3 text-right">
                    <PnL amount={t.pnl} currency="USD" />
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={t.status === "Win" ? "profit" : "loss"}>{t.status}</Badge>
                  </td>
                </tr>
              ))}
              <tr>
                <td colSpan={6} className="px-4 py-2">
                  <Skeleton className="h-5 w-full" />
                </td>
              </tr>
            </tbody>
          </table>
        </Card>
      </Section>

      <Section title="Tabs">
        <Card>
          <Tabs
            label="Trade sections"
            tabs={[
              { value: "overview", label: "Overview", content: <p className="text-sm text-muted">Entry, exit, R multiple and chart go here.</p> },
              { value: "fills", label: "Fills", content: <p className="text-sm text-muted">Each fill with time, price, qty and fee.</p> },
              { value: "notes", label: "Notes", content: <p className="text-sm text-muted">Your notes and screenshots.</p> },
            ]}
          />
        </Card>
      </Section>

      <Section title="Calendar">
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <Card>
            <CalendarMonth month="2026-12" days={sampleDays} currency="USD" today="2026-12-11" />
          </Card>
          <Card>
            <CalendarMonth month="2026-12" days={sampleDays} currency="USD" today="2026-12-11" compact />
          </Card>
        </div>
      </Section>

      <Section title="Feedback">
        <div className="flex flex-col gap-3">
          <Banner tone="info">Delta India synced 3 minutes ago.</Banner>
          <Banner tone="warning" action={<Button size="sm" variant="secondary" icon={<Link2 aria-hidden className="size-4" />}>Reconnect Schwab</Button>}>
            Your Schwab connection expires tomorrow. Reconnect to keep trades flowing in.
          </Banner>
          <Banner tone="danger">Sync failed: Delta rejected the API key. Check that it has Read Data permission.</Banner>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <EmptyState
              icon={Inbox}
              title="No trades yet"
              help="Connect a broker or upload a CSV and your trades will show up here."
              action={<Button icon={<Plus aria-hidden className="size-4" />}>Connect a broker</Button>}
            />
          </Card>
          <Card>
            <ErrorState title="Couldn't load trades" detail="The server didn't answer. Your data is safe." />
          </Card>
        </div>
        <FileDrop label="Drop a thinkorswim statement CSV here, or click to choose" hint="We read the trade history and cash balance sections." />
      </Section>

      <Section title="Dialogs">
        <div className="flex flex-wrap gap-3">
          <Dialog
            trigger={<Button variant="secondary">Open dialog</Button>}
            title="Delete this trade?"
            description="This removes the trade and its notes. Fills come back on the next sync."
          >
            <div className="flex justify-end gap-2">
              <DialogClose asChild>
                <Button variant="ghost">Cancel</Button>
              </DialogClose>
              <Button variant="danger">Delete trade</Button>
            </div>
          </Dialog>
          <Dialog trigger={<Button variant="secondary">Open side sheet</Button>} title="SPY 12 Dec 26 731 C" side="right">
            <p className="text-sm text-muted">Quick trade view slides in from the right.</p>
          </Dialog>
        </div>
      </Section>
    </main>
  );
}
