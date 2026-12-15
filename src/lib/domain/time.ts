/** Offset (ms) of a time zone from UTC at a given instant. */
function tzOffset(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Wall-clock time in a zone → ISO UTC string. Handles DST by re-checking the offset. */
export function zonedToUtc(
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
  s: number,
  timeZone: string,
  ms = 0,
): string {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s, ms);
  let utc = guess - tzOffset(guess, timeZone);
  const off2 = tzOffset(utc, timeZone);
  utc = guess - off2;
  return new Date(utc).toISOString();
}

/** Format an ISO time in a zone, e.g. "12 Dec 10:04". */
export function formatInZone(iso: string, timeZone: string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, ...opts }).format(new Date(iso));
}
