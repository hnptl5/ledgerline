"use client";

import { useActionState, useState } from "react";
import { Check } from "lucide-react";
import { saveGoalsForm, type GoalsState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/display";
import { Input } from "@/components/ui/form";
import { Banner } from "@/components/ui/feedback";
import type { Goals } from "@/lib/domain/goals";

/** Limits and targets for the active account. Empty box = off. */
export function GoalsForm({ goals, prefix, accountName }: { goals: Goals; prefix: string; accountName: string }) {
  const [state, action, pending] = useActionState<GoalsState, FormData>(saveGoalsForm, { status: "idle" });
  const [edited, setEdited] = useState(false);
  const v = (n?: number) => (n == null ? "" : String(n));

  return (
    <Card>
      <form
        suppressHydrationWarning
        action={(fd) => {
          setEdited(false);
          return action(fd);
        }}
        onChange={() => setEdited(true)}
        className="flex flex-col gap-4"
        noValidate
      >
        <div>
          <h2 className="text-lg text-fg">Set your limits</h2>
          <p className="text-sm text-muted">For {accountName}. Leave a box empty to turn it off.</p>
        </div>
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-medium text-fg">Risk limits</legend>
          <Input name="dailyMaxLoss" label="Daily max loss" hint="Stop trading for the day once you've lost this much." prefix={prefix} inputMode="decimal" defaultValue={v(goals.dailyMaxLoss)} />
          <Input name="maxLossPerTrade" label="Max loss per trade" hint="No single trade should lose more than this." prefix={prefix} inputMode="decimal" defaultValue={v(goals.maxLossPerTrade)} />
          <Input name="maxTradesPerDay" label="Max trades a day" hint="Counts trades opened that day." inputMode="numeric" defaultValue={v(goals.maxTradesPerDay)} />
        </fieldset>
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-medium text-fg">Targets</legend>
          <Input name="dailyProfitGoal" label="Daily profit goal" prefix={prefix} inputMode="decimal" defaultValue={v(goals.dailyProfitGoal)} />
          <Input name="monthlyGoal" label="Monthly profit goal" prefix={prefix} inputMode="decimal" defaultValue={v(goals.monthlyGoal)} />
        </fieldset>
        {state.status === "error" && <Banner tone="danger">{state.message}</Banner>}
        <div className="flex items-center gap-3">
          <Button type="submit" loading={pending}>
            Save goals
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
    </Card>
  );
}
