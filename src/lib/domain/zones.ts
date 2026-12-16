/** Time zones offered for showing trades. Changing one moves trades between calendar days. */
export const DISPLAY_ZONES = [
  { id: "Asia/Kolkata", label: "India (IST)" },
  { id: "America/New_York", label: "New York (ET)" },
  { id: "America/Chicago", label: "Chicago (CT)" },
  { id: "Europe/London", label: "London" },
  { id: "Asia/Dubai", label: "Dubai" },
  { id: "Asia/Singapore", label: "Singapore" },
  { id: "UTC", label: "UTC" },
] as const;

export const isDisplayZone = (z: string) => DISPLAY_ZONES.some((d) => d.id === z);

/** Brokers a new account can use, and what each implies. */
export const NEW_ACCOUNT_BROKERS = {
  delta_india: { label: "Delta Exchange India", currency: "INR", timeZone: "Asia/Kolkata", how: "API sync or CSV" },
  schwab: { label: "thinkorswim / Schwab", currency: "USD", timeZone: "Asia/Kolkata", how: "CSV statement; API sync once Schwab approves" },
  robinhood_csv: { label: "Robinhood", currency: "USD", timeZone: "America/New_York", how: "Account activity report (CSV)" },
} as const;
