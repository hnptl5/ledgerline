import { getUser } from "@/lib/auth/session";
import { parseSymbols, stockQuotesConfigured } from "@/lib/market/stock-quotes";
import { companyProfile, nextEarnings } from "@/lib/market/finnhub-cached";

const headers = { "Cache-Control": "no-store" };

/** Company name and next earnings date for the signed-in owner's open stock positions. */
export async function GET(req: Request) {
  if (!(await getUser())) return Response.json({ error: "signed_out" }, { status: 401, headers });
  if (!stockQuotesConfigured()) return Response.json({ error: "not_configured" }, { status: 503, headers });
  const symbols = parseSymbols(new URL(req.url).searchParams.get("symbols"));
  const rows = await Promise.all(symbols.map(async (s) => [s, { profile: await companyProfile(s), earnings: await nextEarnings(s) }] as const));
  return Response.json({ info: Object.fromEntries(rows) }, { headers });
}
