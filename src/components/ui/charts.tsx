"use client";

/*
 * Small inline-SVG charts. Rules (from the dataviz checks):
 * - Profit/loss colours fail red/green colour-blind separation on their own
 *   (deutan ΔE 5.2), so sign is always also shown by position (above/below the
 *   zero line) and by +/− in every label and tooltip.
 * - One series → no legend. 2px line, ≥8px hover marker, recessive grid.
 * - Hover/focus tooltip on every chart; a table view for screen readers and checking.
 */
import { useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/lib/cn";
import { formatMoney, type Currency } from "@/lib/format";

const W = 640;
const H = 220;
const PAD = { top: 12, right: 12, bottom: 24, left: 64 };

export function niceTicks(min: number, max: number, count = 4): number[] {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const ticks: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.001; v += step) ticks.push(Math.round(v / step) * step);
  return ticks;
}

function shortMoney(n: number, currency: Currency): string {
  const sym = currency === "INR" ? "₹" : "$";
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (a >= 1e7 && currency === "INR") return `${sign}${sym}${(a / 1e7).toFixed(1)}Cr`;
  if (a >= 1e5 && currency === "INR") return `${sign}${sym}${(a / 1e5).toFixed(1)}L`;
  if (a >= 1e6) return `${sign}${sym}${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${sign}${sym}${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k`;
  return `${sign}${sym}${Math.round(a)}`;
}

export function TableToggle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <details className="group mt-2">
      <summary className="cursor-pointer text-xs text-muted hover:text-fg" aria-controls={id}>
        View as table
      </summary>
      <div id={id} className="mt-2 max-h-64 overflow-auto rounded-md border border-border">
        {children}
      </div>
    </details>
  );
}

type Point = { label: string; value: number };

function useScale(values: number[], includeZero = true) {
  return useMemo(() => {
    const lo = Math.min(...values, includeZero ? 0 : Infinity);
    const hi = Math.max(...values, includeZero ? 0 : -Infinity);
    const ticks = niceTicks(lo, hi);
    const min = Math.min(ticks[0], lo);
    const max = Math.max(ticks[ticks.length - 1], hi);
    const y = (v: number) => PAD.top + (1 - (v - min) / (max - min || 1)) * (H - PAD.top - PAD.bottom);
    return { ticks, y };
  }, [values, includeZero]);
}

function Grid({ ticks, y, currency }: { ticks: number[]; y: (v: number) => number; currency: Currency }) {
  return (
    <g aria-hidden>
      {ticks.map((t) => (
        <g key={t}>
          <line
            x1={PAD.left}
            x2={W - PAD.right}
            y1={y(t)}
            y2={y(t)}
            className={t === 0 ? "stroke-border-input" : "stroke-border"}
            strokeWidth={1}
            strokeDasharray={t === 0 ? undefined : "2 4"}
          />
          <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-subtle text-xs num">
            {shortMoney(t, currency)}
          </text>
        </g>
      ))}
    </g>
  );
}

function Tooltip({ x, y, title, value, currency }: { x: number; y: number; title: string; value: number; currency: Currency }) {
  const left = (x / W) * 100;
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border border-border bg-surface-raised px-2.5 py-1.5 text-xs shadow-pop"
      style={{ left: `clamp(4.5rem, ${left}%, calc(100% - 4.5rem))`, top: `${(y / H) * 100}%`, marginTop: -10 }}
    >
      <div className="whitespace-nowrap text-muted">{title}</div>
      <div className={cn("whitespace-nowrap font-semibold num", value > 0 ? "text-profit" : value < 0 ? "text-loss" : "text-fg")}>
        {formatMoney(value, currency, { sign: true })}
      </div>
    </div>
  );
}

/** Index under the pointer, and keyboard stepping with ←/→. */
function useHover(n: number, xAt: (i: number) => number) {
  const ref = useRef<SVGSVGElement>(null);
  const [i, setI] = useState<number | null>(null);
  function onMove(e: PointerEvent<SVGSVGElement>) {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    let bestD = Infinity;
    for (let k = 0; k < n; k++) {
      const d = Math.abs(xAt(k) - px);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    setI(best);
  }
  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === "ArrowRight") setI((p) => Math.min(n - 1, (p ?? -1) + 1));
    else if (e.key === "ArrowLeft") setI((p) => Math.max(0, (p ?? n) - 1));
    else if (e.key === "Escape") setI(null);
    else return;
    e.preventDefault();
  }
  return { ref, i, onMove, onLeave: () => setI(null), onKey };
}

export function EquityChart({ points, currency, label }: { points: Point[]; currency: Currency; label: string }) {
  const tableId = useId();
  const fillId = `eq-fill-${tableId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const values = useMemo(() => points.map((p) => p.value), [points]);
  const { ticks, y } = useScale(values);
  const xAt = (k: number) => PAD.left + (points.length <= 1 ? 0 : (k / (points.length - 1)) * (W - PAD.left - PAD.right));
  const h = useHover(points.length, xAt);

  if (points.length < 2) {
    return <p className="py-10 text-center text-sm text-muted">Need at least 2 closed trades to draw the curve.</p>;
  }
  const d = points.map((p, k) => `${k ? "L" : "M"}${xAt(k).toFixed(1)},${y(p.value).toFixed(1)}`).join("");
  const last = points[points.length - 1];

  return (
    <div>
      <div className="relative">
        <svg
          ref={h.ref}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-none select-none"
          role="img"
          aria-label={`${label}. Ends at ${formatMoney(last.value, currency, { sign: true })} after ${points.length} trades. Use left and right arrows to step through.`}
          tabIndex={0}
          onPointerMove={h.onMove}
          onPointerLeave={h.onLeave}
          onKeyDown={h.onKey}
          onBlur={h.onLeave}
        >
          <defs>
            <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--ll-color-accent)" stopOpacity={0.28} />
              <stop offset="100%" stopColor="var(--ll-color-accent)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <Grid ticks={ticks} y={y} currency={currency} />
          <path
            aria-hidden
            d={`${d}L${xAt(points.length - 1).toFixed(1)},${(H - PAD.bottom).toFixed(1)}L${xAt(0).toFixed(1)},${(H - PAD.bottom).toFixed(1)}Z`}
            fill={`url(#${fillId})`}
          />
          <path d={d} fill="none" className="stroke-accent" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {h.i != null && (
            <g aria-hidden>
              <line x1={xAt(h.i)} x2={xAt(h.i)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-border-input" strokeWidth={1} />
              <circle cx={xAt(h.i)} cy={y(points[h.i].value)} r={5} className="fill-accent stroke-surface" strokeWidth={2} />
            </g>
          )}
          <text x={PAD.left} y={H - 6} className="fill-subtle text-xs">
            {points[0].label}
          </text>
          <text x={W - PAD.right} y={H - 6} textAnchor="end" className="fill-subtle text-xs">
            {last.label}
          </text>
        </svg>
        {h.i != null && (
          <Tooltip x={xAt(h.i)} y={y(points[h.i].value)} title={`Trade ${h.i + 1} · ${points[h.i].label}`} value={points[h.i].value} currency={currency} />
        )}
      </div>
      <TableToggle id={tableId}>
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-surface-raised text-left text-muted">
            <tr>
              <th scope="col" className="px-3 py-1.5 font-medium">#</th>
              <th scope="col" className="px-3 py-1.5 font-medium">Closed</th>
              <th scope="col" className="px-3 py-1.5 text-right font-medium">Cumulative P&L</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p, k) => (
              <tr key={k} className="border-t border-border">
                <td className="px-3 py-1 text-muted num">{k + 1}</td>
                <td className="px-3 py-1">{p.label}</td>
                <td className="px-3 py-1 text-right num">{formatMoney(p.value, currency, { sign: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableToggle>
    </div>
  );
}

export function PnlBars({ points, currency, label }: { points: Point[]; currency: Currency; label: string }) {
  const tableId = useId();
  const values = useMemo(() => points.map((p) => p.value), [points]);
  const { ticks, y } = useScale(values);
  const n = points.length;
  const plotW = W - PAD.left - PAD.right;
  const slot = n ? plotW / n : plotW;
  const barW = Math.max(2, Math.min(28, slot - 2)); // 2px surface gap between bars
  const xAt = (k: number) => PAD.left + slot * k + slot / 2;
  const h = useHover(n, xAt);

  if (n === 0) return <p className="py-10 text-center text-sm text-muted">No closed trades in this range.</p>;
  const zero = y(0);
  const r = Math.min(4, barW / 2);

  return (
    <div>
      <div className="relative">
        <svg
          ref={h.ref}
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full touch-none select-none"
          role="img"
          aria-label={`${label}. ${values.filter((v) => v > 0).length} green days and ${values.filter((v) => v < 0).length} red days. Use left and right arrows to step through.`}
          tabIndex={0}
          onPointerMove={h.onMove}
          onPointerLeave={h.onLeave}
          onKeyDown={h.onKey}
          onBlur={h.onLeave}
        >
          <Grid ticks={ticks} y={y} currency={currency} />
          {points.map((p, k) => {
            const top = Math.min(y(p.value), zero);
            const height = Math.max(1, Math.abs(y(p.value) - zero));
            const x = xAt(k) - barW / 2;
            const up = p.value >= 0;
            // Rounded only at the data end; flat on the zero line.
            const rr = Math.min(r, height);
            const path = up
              ? `M${x},${zero}V${top + rr}Q${x},${top} ${x + rr},${top}H${x + barW - rr}Q${x + barW},${top} ${x + barW},${top + rr}V${zero}Z`
              : `M${x},${zero}V${top + height - rr}Q${x},${top + height} ${x + rr},${top + height}H${x + barW - rr}Q${x + barW},${top + height} ${x + barW},${top + height - rr}V${zero}Z`;
            return (
              <path
                key={k}
                d={path}
                className={cn(up ? "fill-profit" : "fill-loss", h.i != null && h.i !== k && "opacity-50")}
              />
            );
          })}
          <text x={PAD.left} y={H - 6} className="fill-subtle text-xs">
            {points[0].label}
          </text>
          <text x={W - PAD.right} y={H - 6} textAnchor="end" className="fill-subtle text-xs">
            {points[n - 1].label}
          </text>
        </svg>
        {h.i != null && <Tooltip x={xAt(h.i)} y={Math.min(y(points[h.i].value), zero)} title={points[h.i].label} value={points[h.i].value} currency={currency} />}
      </div>
      <TableToggle id={tableId}>
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-surface-raised text-left text-muted">
            <tr>
              <th scope="col" className="px-3 py-1.5 font-medium">Day</th>
              <th scope="col" className="px-3 py-1.5 text-right font-medium">Net P&L</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p, k) => (
              <tr key={k} className="border-t border-border">
                <td className="px-3 py-1">{p.label}</td>
                <td className="px-3 py-1 text-right num">{formatMoney(p.value, currency, { sign: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableToggle>
    </div>
  );
}
