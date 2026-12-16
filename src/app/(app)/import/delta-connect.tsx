"use client";

import { useActionState, useTransition } from "react";
import { removeDeltaKey, saveDeltaKey, syncNow, type DeltaKeyState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/feedback";
import { Input } from "@/components/ui/form";

export function DeltaKeyForm() {
  const [state, action, pending] = useActionState<DeltaKeyState, FormData>(saveDeltaKey, { status: "idle" });
  return (
    <form suppressHydrationWarning action={action} className="flex flex-col gap-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
        <li>On Delta India, open Account → API Keys → Create new key.</li>
        <li>
          Tick <span className="text-fg">Read Data</span> only. Leave <span className="text-fg">Trading</span> off.
        </li>
        <li>Paste the key and secret here. We check them with Delta, then store them encrypted.</li>
      </ol>
      <Input label="API key" name="apiKey" autoComplete="off" spellCheck={false} required />
      <Input label="API secret" name="apiSecret" type="password" autoComplete="off" spellCheck={false} required />
      <div aria-live="polite">
        {state.status === "error" && <Banner tone="danger">{state.message}</Banner>}
        {state.status === "saved" && (
          <Banner tone={state.syncError ? "warning" : "info"}>
            Key saved. {state.syncError ? `First sync: ${state.syncError}` : `First sync added ${state.fillsAdded} fills.`}
          </Banner>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending}>
          {pending ? "Checking with Delta" : "Check and save key"}
        </Button>
        <p className="text-xs text-subtle">Ledgerline only reads. It has no code that can place or cancel orders.</p>
      </div>
    </form>
  );
}

export function DeltaConnectedActions({ canSync = true }: { canSync?: boolean }) {
  const [pending, start] = useTransition();
  const [removing, startRemove] = useTransition();
  return (
    <div className="flex flex-wrap gap-3">
      {canSync ? (
        <Button variant="secondary" loading={pending} onClick={() => start(() => syncNow())}>
          {pending ? "Syncing" : "Sync now"}
        </Button>
      ) : (
        <Button variant="secondary" loading={pending} onClick={() => start(() => syncNow())}>
          {pending ? "Refreshing" : "Refresh"}
        </Button>
      )}
      <Button
        variant="ghost"
        loading={removing}
        onClick={() => {
          if (confirm("Remove the saved Delta key? Trades already synced stay.")) startRemove(() => removeDeltaKey());
        }}
      >
        Remove key
      </Button>
    </div>
  );
}
