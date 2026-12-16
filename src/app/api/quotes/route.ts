import { getUser } from "@/lib/auth/session";
import { parseSymbols, stockQuotes, stockQuotesConfigured } from "@/lib/market/stock-quotes";

const headers = { "Cache-Control": "no-store" };

/** Latest US stock prices for the signed-in owner's open positions. */
export async function GET(req: Request) {
  if (!(await getUser())) return Response.json({ error: "signed_out" }, { status: 401, headers });
  if (!stockQuotesConfigured()) return Response.json({ error: "not_configured" }, { status: 503, headers });
  const symbols = parseSymbols(new URL(req.url).searchParams.get("symbols"));
  if (!symbols.length) return Response.json({ prices: {} }, { headers });
  return Response.json({ prices: await stockQuotes(symbols) }, { headers });
}
