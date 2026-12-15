/** Minimal RFC 4180 CSV parser: quoted fields, escaped quotes, CRLF. Returns rows of raw strings. */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Excel-style ="12345" → 12345 and trims. */
export function cleanCell(v: string | undefined): string {
  if (v == null) return "";
  const t = v.trim();
  // ="123" arrives as ="123" or, after quote handling, as =123
  const m = /^="?(.*?)"?$/.exec(t);
  return (t.startsWith("=") && m ? m[1] : t).trim();
}

/** "$2,847.42" / "(320.00)" / "-1.30" / "" → number (NaN when empty). */
export function parseNumber(v: string | undefined): number {
  const t = cleanCell(v).replace(/[$₹,\s]/g, "");
  if (t === "" || t === "--" || t === "~") return NaN;
  const neg = /^\(.*\)$/.test(t);
  const n = Number(neg ? t.slice(1, -1) : t);
  return neg ? -n : n;
}

/** Stable short hash for fallback ids. */
export function hashId(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519);
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36);
}
