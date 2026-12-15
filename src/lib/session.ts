import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { listAccounts } from "./data/store";
import type { BrokerAccount } from "./domain/types";

export const ACCOUNT_COOKIE = "ll-account";

/** The broker account every screen shows. Falls back to the user's first account. */
export async function getActiveAccount(): Promise<{ account: BrokerAccount; accounts: BrokerAccount[] }> {
  const accounts = await listAccounts();
  if (accounts.length === 0) redirect("/login");
  const id = (await cookies()).get(ACCOUNT_COOKIE)?.value;
  const account = accounts.find((a) => a.id === id) ?? accounts[0];
  return { account, accounts };
}
