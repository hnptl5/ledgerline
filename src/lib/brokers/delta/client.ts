/*
 * Delta Exchange India REST client. READ ONLY by construction: GET only, and only
 * the paths in READ_PATHS. There is no code here that can place, change or cancel
 * an order. Docs: https://docs.delta.exchange (base https://api.india.delta.exchange).
 */
import { createHmac } from "node:crypto";

export const DELTA_INDIA_BASE = "https://api.india.delta.exchange";
const READ_PATHS = new Set(["/v2/fills", "/v2/wallet/transactions", "/v2/wallet/balances"]);

export interface DeltaCreds {
  apiKey: string;
  apiSecret: string;
}

export class DeltaError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export interface DeltaPage<T> {
  result: T[];
  after: string | null;
}

/** Signature = hex HMAC-SHA256(secret, method + timestamp + path + "?query" + body), timestamp in seconds. */
export function sign(secret: string, method: string, timestamp: string, path: string, query: string, body = ""): string {
  return createHmac("sha256", secret).update(method + timestamp + path + query + body).digest("hex");
}

/** Delta's specific reason first: it sends several of them with HTTP 401. */
function friendly(status: number, code: string): string {
  if (code === "ip_not_whitelisted_for_api_key")
    return "Delta refused this key from this server's IP address: the key is limited to whitelisted IPs. Remove the IP whitelist on the key in Delta, or use CSV import.";
  if (code === "SignatureExpired") return "Delta rejected the request time. Check this computer's clock is correct.";
  if (code === "UnauthorizedApiAccess") return "This key isn't allowed to read that data. It needs the Read Data permission.";
  if (code === "invalid_api_key") return "Delta didn't accept this API key. Check the key and secret.";
  if (status === 401) return `Delta refused the key (${code || "401"}). Check the key, its permissions and any IP whitelist.`;
  if (status === 403) return "This key isn't allowed to read that data. It needs the Read Data permission.";
  if (status === 429) return "Delta's rate limit was hit. The next sync will continue.";
  return `Delta returned an error (${code || status}).`;
}

export async function deltaGet<T>(
  path: string,
  params: Record<string, string | number | undefined>,
  creds: DeltaCreds,
  opts: { fetch?: typeof fetch; now?: () => number; base?: string } = {},
): Promise<{ result: T; meta?: { after?: string | null } }> {
  if (!READ_PATHS.has(path)) throw new Error(`Refusing to call ${path}: not a read-only Delta endpoint.`);
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
  const query = qs.size ? `?${qs.toString()}` : "";
  const timestamp = String(Math.floor((opts.now?.() ?? Date.now()) / 1000));
  const res = await (opts.fetch ?? fetch)(`${opts.base ?? DELTA_INDIA_BASE}${path}${query}`, {
    method: "GET",
    headers: {
      "api-key": creds.apiKey,
      timestamp,
      signature: sign(creds.apiSecret, "GET", timestamp, path, query),
      "User-Agent": "ledgerline/0.1 (node)",
      Accept: "application/json",
    },
    cache: "no-store",
  });
  let json: { success?: boolean; result?: T; meta?: { after?: string | null }; error?: { code?: string } } = {};
  try {
    json = await res.json();
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok || json.success === false) {
    const code = json.error?.code ?? "";
    throw new DeltaError(friendly(res.status, code), code || String(res.status), res.status);
  }
  return { result: json.result as T, meta: json.meta };
}

/** Walks `after` cursors until the end (or `maxPages`, to stay well inside rate limits). */
export async function deltaGetAll<T>(
  path: string,
  params: Record<string, string | number | undefined>,
  creds: DeltaCreds,
  opts: { fetch?: typeof fetch; now?: () => number; base?: string; maxPages?: number } = {},
): Promise<{ items: T[]; complete: boolean }> {
  const items: T[] = [];
  let after: string | undefined;
  for (let page = 0; page < (opts.maxPages ?? 100); page++) {
    const { result, meta } = await deltaGet<T[]>(path, { ...params, after }, creds, opts);
    items.push(...(result ?? []));
    if (!meta?.after || !(result ?? []).length) return { items, complete: true };
    after = meta.after;
  }
  return { items, complete: false };
}
