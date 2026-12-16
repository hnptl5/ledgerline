"use client";

/*
 * Candles around one trade, with its fills, planned stop/target and a replay.
 * Dataviz rules applied:
 * - Up/down is shown by shape as well as colour: up candles hollow, down filled.
 * - Buys ▲ and sells ▼ differ by shape; markers ≥8px with a 2px surface ring.
 * - Stop/target are reference lines: 1.5px dashed, secondary ink, named with their number.
 * - Crosshair snaps to the bar; ←/→ step with the keyboard; a table view is available.
 */
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { Pause, Play, SkipBack, SkipForward, Rewind } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatMoney, type Currency } from "@/lib/format";
import { fmtPrice } from "@/lib/display";
import { barIndex, spreadLabels, withLivePrice, type Candle } from "@/lib/market/candles";
import { useDeltaPrices } from "@/lib/market/use-delta-prices";
import { niceTicks, TableToggle } from "./charts";
import { Button, IconButton } from "./button";

const W = 760;
const H = 320;
const PAD = { top: 14, right: 86, bottom: 26, left: 12 };

export interface ChartFill {
  time: number; // ms
  side: "buy" | "sell";
  qty: number;
  price: number;
}

const SPEEDS = [1, 2, 4, 8] as const;

export function PriceChart({
  candles: baseCandles,
  seconds,
  fills,
  openedAt,
  closedAt,
  stop,
  target,
  multiplier,
  currency,
  zone,
  symbol,
  live,
}: {
  candles: Candle[];
  seconds: number;
  fills: ChartFill[];
  openedAt: number;
  closedAt?: number;
  stop?: number;
  target?: number;
  multiplier: number;
  currency: Currency;
  zone: string;
  symbol: string;
  /** While the trade is open: follow Delta's live price (account-currency rate). */
  live?: { rate: number };
}) {
  const { prices } = useDeltaPrices(live ? [symbol] : [], live?.rate ?? 1);
  const livePrice = live ? prices[symbol]?.price : undefined;
  const candles = useMemo(
    () => withLivePrice(baseCandles, livePrice, seconds, Date.now()),
    [baseCandles, livePrice, seconds],
  );
  const tableId = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [upto, setUpto] = useState<number | null>(null); // replay: last bar shown
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(2);
  const n = candles.length;

  const fillBars = useMemo(
    () => fills.map((f) => ({ ...f, bar: barIndex(candles, f.time, seconds) })),
    [fills, candles, seconds],
  );
  const firstTradeBar = Math.max(0, barIndex(candles, openedAt, seconds));

  // Price scale covers the candles plus stop/target, so the lines are always on the chart.
  const { ticks, y } = useMemo(() => {
    const lows = candles
      .map((c) => c.l)
      .concat(
        stop ?? [],
        target ?? [],
        fills.map((f) => f.price),
      );
    const highs = candles
      .map((c) => c.h)
      .concat(
        stop ?? [],
        target ?? [],
        fills.map((f) => f.price),
      );
    let lo = Math.min(...lows),
      hi = Math.max(...highs);
    const pad = (hi - lo || hi * 0.01 || 1) * 0.06;
    lo -= pad;
    hi += pad;
    const ticks = niceTicks(lo, hi, 5).filter((t) => t >= lo && t <= hi);
    return {
      ticks,
      y: (v: number) =>
        PAD.top + (1 - (v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom),
    };
  }, [candles, stop, target, fills]);

  const slot = (W - PAD.left - PAD.right) / Math.max(1, n);
  const xAt = (i: number) => PAD.left + slot * (i + 0.5);
  const body = Math.max(1, Math.min(10, slot * 0.62));
  const shown = upto ?? n - 1;

  // Replay timer.
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setUpto((u) => {
        const next = (u ?? firstTradeBar) + 1;
        if (next >= n - 1) {
          setPlaying(false);
          return n - 1;
        }
        return next;
      });
    }, 600 / speed);
    return () => clearInterval(id);
  }, [playing, speed, n, firstTradeBar]);

  const time = (ms: number, withDate = false) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      ...(seconds >= 86400 || withDate
        ? { day: "numeric", month: "short" }
        : {}),
      ...(seconds < 86400
        ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
        : {}),
    }).format(ms);

  // Gross P&L at the close of bar i, from fills up to then (before fees).
  function pnlAt(i: number) {
    let pos = 0,
      cash = 0;
    for (const f of fillBars) {
      if (f.bar === -1 || f.bar > i) continue;
      const q = f.side === "buy" ? f.qty : -f.qty;
      pos += q;
      cash -= q * f.price * multiplier;
    }
    return { pos, pnl: cash + pos * candles[i].c * multiplier };
  }

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const r = svg.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setHover(Math.max(0, Math.min(shown, Math.floor((px - PAD.left) / slot))));
  }
  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === "ArrowRight") setHover((p) => Math.min(shown, (p ?? -1) + 1));
    else if (e.key === "ArrowLeft")
      setHover((p) => Math.max(0, (p ?? shown + 1) - 1));
    else if (e.key === "Escape") setHover(null);
    else return;
    e.preventDefault();
  }

  const xTicks = useMemo(() => {
    const every = Math.max(1, Math.ceil(n / 6));
    return candles
      .map((c, i) => ({ i, t: c.t }))
      .filter(({ i }) => i % every === 0 && i > 0);
  }, [candles, n]);

  const refs = [
    stop != null && { name: "Stop", v: stop },
    target != null && { name: "Target", v: target },
    livePrice != null && { name: "Now", v: livePrice },
  ].filter(Boolean) as { name: string; v: number }[];
  // Keep the labels from overlapping.
  const labelY = spreadLabels(refs.map((r) => y(r.v)));

  const h = hover != null && hover <= shown ? hover : null;
  const hc = h != null ? candles[h] : null;
  const replaying = upto != null;
  const at = replaying ? pnlAt(shown) : null;
  const spanX0 = xAt(firstTradeBar) - slot / 2;
  const lastTradeBar = closedAt ? barIndex(candles, closedAt, seconds) : n - 1;
  const spanX1 =
    xAt(Math.min(shown, lastTradeBar === -1 ? n - 1 : lastTradeBar)) + slot / 2;

  return (
    <div className="flex flex-col gap-3">
      {/* Below ~560px the labels would be too small to read, so the chart scrolls sideways instead. */}
      <div className="-mx-1 overflow-x-auto px-1">
        <div className="relative min-w-[560px]">
          <svg
            ref={svg}
            viewBox={`0 0 ${W} ${H}`}
            className="block h-auto w-full touch-pan-y select-none outline-none focus-visible:ring-2 focus-visible:ring-focus"
            role="img"
            aria-label={`${symbol} price, ${n} bars. Use the left and right arrow keys to read each bar.`}
            tabIndex={0}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            onKeyDown={onKey}
          >
            {/* grid + price axis on the right */}
            <g aria-hidden>
              {ticks.map((t) => (
                <g key={t}>
                  <line
                    x1={PAD.left}
                    x2={W - PAD.right}
                    y1={y(t)}
                    y2={y(t)}
                    className="stroke-border"
                    strokeDasharray="2 4"
                  />
                  <text
                    x={W - PAD.right + 6}
                    y={y(t)}
                    dy="0.32em"
                    className="fill-subtle text-[11px] num"
                  >
                    {fmtPrice(t, currency)}
                  </text>
                </g>
              ))}
              {xTicks.map(({ i, t }) => (
                <text
                  key={i}
                  x={xAt(i)}
                  y={H - 8}
                  textAnchor="middle"
                  className="fill-subtle text-[11px] num"
                >
                  {time(t)}
                </text>
              ))}
            </g>

            {/* while the trade was open */}
            {spanX1 > spanX0 && (
              <rect
                aria-hidden
                x={spanX0}
                y={PAD.top}
                width={spanX1 - spanX0}
                height={H - PAD.top - PAD.bottom}
                className="fill-accent-soft"
                opacity={0.5}
              />
            )}

            {/* candles */}
            <g aria-hidden>
              {candles.slice(0, shown + 1).map((c, i) => {
                const up = c.c >= c.o;
                const top = y(Math.max(c.o, c.c));
                const bh = Math.max(1, Math.abs(y(c.o) - y(c.c)));
                return (
                  <g key={c.t} className={up ? "text-profit" : "text-loss"}>
                    <line
                      x1={xAt(i)}
                      x2={xAt(i)}
                      y1={y(c.h)}
                      y2={y(c.l)}
                      stroke="currentColor"
                      strokeWidth={1}
                    />
                    <rect
                      x={xAt(i) - body / 2}
                      y={top}
                      width={body}
                      height={bh}
                      rx={Math.min(1.5, body / 4)}
                      fill={up ? "var(--color-surface)" : "currentColor"}
                      stroke="currentColor"
                      strokeWidth={1}
                    />
                  </g>
                );
              })}
            </g>

            {/* stop / target reference lines */}
            {refs.map((r, k) => (
              <g key={r.name} aria-hidden>
                <line
                  x1={PAD.left}
                  x2={W - PAD.right}
                  y1={y(r.v)}
                  y2={y(r.v)}
                  className="stroke-muted"
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
                />
                <text
                  x={W - PAD.right + 6}
                  y={labelY[k]}
                  dy="0.32em"
                  className="fill-fg text-[11px] font-semibold"
                >
                  {r.name}
                </text>
              </g>
            ))}

            {/* fills */}
            <g aria-hidden>
              {fillBars
                .filter((f) => f.bar !== -1 && f.bar <= shown)
                .map((f, k) => {
                  const cx = xAt(f.bar),
                    cy = y(f.price),
                    s = 6;
                  const d =
                    f.side === "buy"
                      ? `M${cx},${cy - s} L${cx + s},${cy + s * 0.8} L${cx - s},${cy + s * 0.8}Z`
                      : `M${cx},${cy + s} L${cx + s},${cy - s * 0.8} L${cx - s},${cy - s * 0.8}Z`;
                  return (
                    <path
                      key={k}
                      d={d}
                      className="fill-accent stroke-surface"
                      strokeWidth={2}
                      paintOrder="stroke"
                    />
                  );
                })}
            </g>

            {/* crosshair */}
            {h != null && (
              <line
                aria-hidden
                x1={xAt(h)}
                x2={xAt(h)}
                y1={PAD.top}
                y2={H - PAD.bottom}
                className="stroke-border-input"
                strokeWidth={1}
              />
            )}
          </svg>

          {hc && h != null && (
            <div
              role="status"
              className="pointer-events-none absolute top-2 z-10 rounded-md border border-border bg-surface-raised px-2.5 py-1.5 text-xs shadow-pop"
              style={
                xAt(h) / W > 0.55
                  ? { left: "0.5rem" }
                  : { right: `calc(${(PAD.right / W) * 100}% + 0.5rem)` }
              }
            >
              <div className="text-muted num">{time(hc.t, true)}</div>
              <div className="grid grid-cols-[auto_auto] gap-x-3 num">
                <span className="text-subtle">Open</span>
                <span className="text-right text-fg">
                  {fmtPrice(hc.o, currency)}
                </span>
                <span className="text-subtle">High</span>
                <span className="text-right text-fg">
                  {fmtPrice(hc.h, currency)}
                </span>
                <span className="text-subtle">Low</span>
                <span className="text-right text-fg">
                  {fmtPrice(hc.l, currency)}
                </span>
                <span className="text-subtle">Close</span>
                <span className="text-right text-fg">
                  {fmtPrice(hc.c, currency)}
                </span>
              </div>
              {fillBars
                .filter((f) => f.bar === h)
                .map((f, k) => (
                  <div key={k} className="mt-1 whitespace-nowrap text-fg num">
                    {f.side === "buy" ? "▲ Bought" : "▼ Sold"} {f.qty} @{" "}
                    {fmtPrice(f.price, currency)}
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* key */}
      <ul
        className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted"
        aria-label="Chart key"
      >
        <li>
          <span aria-hidden className="text-accent">
            ▲
          </span>{" "}
          Buy
        </li>
        <li>
          <span aria-hidden className="text-accent">
            ▼
          </span>{" "}
          Sell
        </li>
        <li>
          <span
            aria-hidden
            className="inline-block h-3 w-4 rounded-sm bg-accent-soft align-middle"
          />{" "}
          Trade open
        </li>
        <li>Hollow candle = closed up, filled = closed down</li>
        {refs.map((r) => (
          <li key={r.name} className="num">
            <span
              aria-hidden
              className="mr-1 inline-block w-4 border-t-[1.5px] border-dashed border-muted align-middle"
            />
            {r.name} {fmtPrice(r.v, currency)}
          </li>
        ))}
      </ul>

      {/* replay */}
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface px-3 py-2">
        {!replaying ? (
          <Button
            size="sm"
            variant="secondary"
            icon={<Rewind aria-hidden className="size-4" />}
            onClick={() => {
              setUpto(Math.max(0, firstTradeBar - 1));
              setHover(null);
            }}
          >
            Replay the trade
          </Button>
        ) : (
          <>
            <IconButton
              size="sm"
              variant="secondary"
              label="Back one bar"
              onClick={() => setUpto((u) => Math.max(0, (u ?? 0) - 1))}
              disabled={playing}
            >
              <SkipBack aria-hidden className="size-4" />
            </IconButton>
            <IconButton
              size="sm"
              variant="secondary"
              label={playing ? "Pause" : "Play"}
              onClick={() => setPlaying((p) => !p)}
              disabled={shown >= n - 1 && !playing}
            >
              {playing ? (
                <Pause aria-hidden className="size-4" />
              ) : (
                <Play aria-hidden className="size-4" />
              )}
            </IconButton>
            <IconButton
              size="sm"
              variant="secondary"
              label="Forward one bar"
              onClick={() => setUpto((u) => Math.min(n - 1, (u ?? 0) + 1))}
              disabled={playing}
            >
              <SkipForward aria-hidden className="size-4" />
            </IconButton>
            <label className="flex items-center gap-1.5 text-xs text-muted">
              Speed
              <select
                suppressHydrationWarning
                value={speed}
                onChange={(e) =>
                  setSpeed(Number(e.target.value) as (typeof SPEEDS)[number])
                }
                className="rounded-sm border border-border-input bg-surface-sunken px-1.5 py-1 text-fg"
              >
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </label>
            <input
              suppressHydrationWarning
              type="range"
              min={0}
              max={n - 1}
              value={shown}
              onChange={(e) => {
                setPlaying(false);
                setUpto(Number(e.target.value));
              }}
              aria-label="Replay position"
              aria-valuetext={time(candles[shown].t, true)}
              className="min-w-32 flex-1 accent-accent"
            />
            <span className="text-xs text-muted num" aria-live="polite">
              {time(candles[shown].t, true)}
              {at && at.pos !== 0 && (
                <>
                  {" · "}holding {Math.abs(at.pos)}{" "}
                  {at.pos > 0 ? "long" : "short"} ·{" "}
                  <span
                    className={
                      at.pnl > 0 ? "text-profit" : at.pnl < 0 ? "text-loss" : ""
                    }
                  >
                    {formatMoney(at.pnl, currency, { sign: true })}
                  </span>{" "}
                  before fees
                </>
              )}
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setPlaying(false);
                setUpto(null);
              }}
            >
              Exit replay
            </Button>
          </>
        )}
      </div>

      <TableToggle id={tableId}>
        <table className="w-full text-xs num">
          <caption className="sr-only">{symbol} candles</caption>
          <thead className="sticky top-0 bg-surface-raised text-left text-muted">
            <tr>
              <th scope="col" className="px-2 py-1 font-medium">
                Time
              </th>
              {["Open", "High", "Low", "Close"].map((k) => (
                <th
                  key={k}
                  scope="col"
                  className="px-2 py-1 text-right font-medium"
                >
                  {k}
                </th>
              ))}
              <th scope="col" className="px-2 py-1 font-medium">
                Fills
              </th>
            </tr>
          </thead>
          <tbody>
            {candles.map((c, i) => (
              <tr
                key={c.t}
                className={cn(
                  "border-t border-border",
                  i >= firstTradeBar &&
                    i <= (lastTradeBar === -1 ? n - 1 : lastTradeBar) &&
                    "bg-accent-soft/40",
                )}
              >
                <td className="px-2 py-1">{time(c.t, true)}</td>
                <td className="px-2 py-1 text-right">
                  {fmtPrice(c.o, currency)}
                </td>
                <td className="px-2 py-1 text-right">
                  {fmtPrice(c.h, currency)}
                </td>
                <td className="px-2 py-1 text-right">
                  {fmtPrice(c.l, currency)}
                </td>
                <td className="px-2 py-1 text-right">
                  {fmtPrice(c.c, currency)}
                </td>
                <td className="px-2 py-1">
                  {fillBars
                    .filter((f) => f.bar === i)
                    .map(
                      (f) =>
                        `${f.side === "buy" ? "Buy" : "Sell"} ${f.qty} @ ${fmtPrice(f.price, currency)}`,
                    )
                    .join(", ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableToggle>
    </div>
  );
}
