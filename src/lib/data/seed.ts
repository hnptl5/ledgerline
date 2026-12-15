/*
 * Made-up sample data so screens have something real to show before a broker
 * is connected. Deterministic (same output every run). Every seeded fill has
 * source "seed" so it can be cleared in one go.
 */
import type { BrokerAccount, Fill } from "../domain/types.ts";

export const SEED_ACCOUNTS: BrokerAccount[] = [
  {
    id: "acc_delta",
    name: "Delta India",
    connector: "delta_india",
    currency: "INR",
    timeZone: "Asia/Kolkata",
    createdAt: "2026-09-01T00:00:00.000Z",
  },
  {
    id: "acc_tos",
    name: "thinkorswim",
    connector: "schwab",
    currency: "USD",
    timeZone: "Asia/Kolkata",
    createdAt: "2026-09-01T00:00:00.000Z",
  },
];

function prng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** ~3 months of sample Delta futures round trips, ending the day before `endDate`. */
export function seedDeltaFills(endDate = "2026-12-15"): Fill[] {
  const rand = prng(42);
  const fills: Fill[] = [];
  const end = Date.parse(`${endDate}T00:00:00Z`);
  let n = 0;
  for (let day = 90; day >= 1; day--) {
    const dayStart = end - day * 86_400_000;
    const dow = new Date(dayStart).getUTCDay();
    if (rand() < (dow === 0 || dow === 6 ? 0.75 : 0.35)) continue; // fewer trades at weekends, skip some days
    const count = 1 + Math.floor(rand() * 3);
    for (let k = 0; k < count; k++) {
      const btc = rand() < 0.55;
      const symbol = btc ? "BTCUSD" : "XAUTUSD";
      const base = btc ? 3_800_000 + (rand() - 0.5) * 400_000 : 312_000 + (rand() - 0.5) * 20_000;
      const qty = btc ? 5 + Math.floor(rand() * 30) : 100 + Math.floor(rand() * 600);
      const long = rand() < 0.5;
      // Slight edge, fat-ish tails: most trades small, a few large.
      const move = (rand() - 0.46) * (rand() < 0.15 ? 0.03 : 0.008);
      const entry = Math.round(base * 2) / 2;
      const exit = Math.round(entry * (1 + (long ? move : -move)) * 2) / 2;
      const open = dayStart + Math.floor((8 + rand() * 12) * 3_600_000) + k * 3_600_000;
      const close = open + Math.floor((2 + rand() * 50) * 60_000);
      const feeRate = btc ? 0.0005 : 0.0001;
      const mult = 0.001;
      for (const [side, price, time, taker] of [
        [long ? "buy" : "sell", entry, open, rand() < 0.5],
        [long ? "sell" : "buy", exit, close, rand() < 0.6],
      ] as const) {
        n++;
        const notional = qty * mult * price;
        fills.push({
          id: `seed_d_${n}`,
          accountId: "acc_delta",
          brokerFillId: `seed-${n}`,
          orderId: `seed-o-${n}`,
          time: new Date(time).toISOString(),
          symbol,
          instrument: "perpetual",
          side,
          qty,
          price,
          multiplier: mult,
          fee: taker ? Math.round(notional * feeRate * 1.18 * 100) / 100 : 0,
          orderType: taker ? "market_order" : "limit_order",
          source: "seed",
        });
      }
    }
  }
  return fills;
}
