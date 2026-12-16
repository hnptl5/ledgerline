import { getUser } from "@/lib/auth/session";
import { parseSymbols, stockQuotes, stockQuotesConfigured } from "@/lib/market/stock-quotes";
import { marketStatus } from "@/lib/market/finnhub-cached";

const headers = { "Cache-Control": "no-store" };

/** Latest US stock prices for the signed-in owner's open positions, and whether the market is open. */
export async function GET(req: Request) {
  if (!(await getUser())) return Response.json({ error: "signed_out" }, { status: 401, headers });
  if (!stockQuotesConfigured()) return Response.json({ error: "not_configured" }, { status: 503, headers });
  const symbols = parseSymbols(new URL(req.url).searchParams.get("symbols"));
  const [prices, market] = await Promise.all([symbols.length ? stockQuotes(symbols) : {}, marketStatus()]);
  return Response.json({ prices, market }, { headers });
}
