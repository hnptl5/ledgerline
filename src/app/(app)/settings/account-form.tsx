"use client";

import { useActionState, useState } from "react";
import { Check } from "lucide-react";
import { addBrokerAccount, saveAccountSettings, type SettingsState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { Banner } from "@/components/ui/feedback";
import { DISPLAY_ZONES, NEW_ACCOUNT_BROKERS } from "@/lib/domain/zones";
import type { BrokerAccount } from "@/lib/domain/types";

/** Name and display time zone for one account. */
export function AccountForm({ account, defaultZoneLabel }: { account: BrokerAccount; defaultZoneLabel: string }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveAccountSettings, { status: "idle" });
  const [edited, setEdited] = useState(false);
  return (
    <form
      suppressHydrationWarning
      action={(fd) => {
        setEdited(false);
        return action(fd);
      }}
      onChange={() => setEdited(true)}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="accountId" value={account.id} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Name" name="name" defaultValue={account.name} maxLength={60} required />
        <Select
          label="Show times in"
          name="displayZone"
          defaultValue={account.displayZone ?? "default"}
          hint="Decides which day a trade lands on in the calendar, journal and goals."
          options={[{ value: "default", label: `Broker default (${defaultZoneLabel})` }, ...DISPLAY_ZONES.map((z) => ({ value: z.id, label: z.label }))]}
        />
      </div>
      {state.status === "error" && <Banner tone="danger">{state.message}</Banner>}
      <div className="flex items-center gap-3">
        <Button type="submit" variant="secondary" size="sm" loading={pending}>
          Save
        </Button>
        <span role="status" className="inline-flex items-center gap-1 text-xs text-profit">
          {state.status === "saved" && !edited && (
            <>
              <Check aria-hidden className="size-3.5" /> Saved
            </>
          )}
        </span>
      </div>
    </form>
  );
}

/** Another account with a supported broker. */
export function AddAccountForm() {
  const [state, action, pending] = useActionState<SettingsState, FormData>(addBrokerAccount, { status: "idle" });
  const [broker, setBroker] = useState<keyof typeof NEW_ACCOUNT_BROKERS>("delta_india");
  const info = NEW_ACCOUNT_BROKERS[broker];
  return (
    <form suppressHydrationWarning action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Select
          label="Broker"
          name="connector"
          value={broker}
          onChange={(e) => setBroker(e.target.value as keyof typeof NEW_ACCOUNT_BROKERS)}
          hint={`${info.currency} · ${info.how}`}
          options={Object.entries(NEW_ACCOUNT_BROKERS).map(([value, b]) => ({ value, label: b.label }))}
        />
        <Input label="Account name" name="name" placeholder="e.g. Delta swing" maxLength={60} required />
      </div>
      {state.status === "error" && <Banner tone="danger">{state.message}</Banner>}
      {state.status === "saved" && <Banner tone="info">{state.message}</Banner>}
      <div>
        <Button type="submit" loading={pending}>
          Add account
        </Button>
      </div>
    </form>
  );
}
