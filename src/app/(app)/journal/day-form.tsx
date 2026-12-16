"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { saveJournal, type JournalSaveState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/display";
import { Checkbox, Select, Textarea } from "@/components/ui/form";
import { Banner } from "@/components/ui/feedback";
import { cn } from "@/lib/cn";
import type { JournalDay, TradingRule } from "@/lib/domain/types";

const MOOD_OPTIONS = [
  { value: "", label: "Not set" },
  { value: "calm", label: "Calm" },
  { value: "focused", label: "Focused" },
  { value: "tired", label: "Tired" },
  { value: "anxious", label: "Anxious" },
  { value: "impatient", label: "Impatient" },
  { value: "frustrated", label: "Frustrated" },
  { value: "overconfident", label: "Overconfident" },
];

const RATINGS = [
  { v: 1, label: "Off plan" },
  { v: 2, label: "Shaky" },
  { v: 3, label: "Mixed" },
  { v: 4, label: "Good" },
  { v: 5, label: "Textbook" },
];

/** Plan, rules checklist and review for one day, saved together. */
export function DayForm({ day, entry, rules }: { day: string; entry?: JournalDay; rules: TradingRule[] }) {
  const [state, action, pending] = useActionState<JournalSaveState, FormData>(saveJournal, { status: "idle" });
  const [edited, setEdited] = useState(false);
  const followed = new Set(entry?.followed ?? []);
  const showSaved = state.status === "saved" && !edited;

  return (
    <form
      suppressHydrationWarning
      action={(fd) => {
        setEdited(false);
        return action(fd);
      }}
      onChange={() => setEdited(true)}
      className="flex flex-col gap-6"
    >
      <input type="hidden" name="day" value={day} />

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg text-fg">Before the open</h2>
        <Textarea
          name="plan"
          label="Plan for the day"
          defaultValue={entry?.plan ?? ""}
          placeholder="Levels you're watching, setups you'll take, your max loss for the day…"
          maxLength={20000}
        />
      </Card>

      <Card className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg text-fg">Rules</h2>
          {rules.length > 0 && <span className="text-xs text-subtle">Tick the ones you kept</span>}
        </div>
        {rules.length === 0 ? (
          <p className="text-sm text-muted">
            You haven&apos;t written any rules yet.{" "}
            <Link href="#rules" className="font-semibold text-accent hover:underline">
              Add your rules
            </Link>{" "}
            and they&apos;ll show here as a checklist every day.
          </p>
        ) : (
          <fieldset className="flex flex-col gap-2.5" onClick={() => setEdited(true)}>
            <legend className="sr-only">Rules you kept today</legend>
            {rules.map((r) => (
              <Checkbox key={r.id} name="followed" value={r.id} label={r.text} defaultChecked={followed.has(r.id)} />
            ))}
          </fieldset>
        )}
      </Card>

      <Card className="flex flex-col gap-4">
        <h2 className="text-lg text-fg">After the close</h2>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-fg">How well did you follow your process?</legend>
          <div className="grid grid-cols-5 gap-1.5">
            {RATINGS.map((r) => (
              <label
                key={r.v}
                className={cn(
                  "flex cursor-pointer flex-col items-center gap-0.5 rounded-md border border-border bg-surface-sunken px-1 py-2 text-center",
                  "hover:border-border-input has-[:checked]:border-accent has-[:checked]:bg-surface-raised",
                  "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
                )}
              >
                <input suppressHydrationWarning type="radio" name="rating" value={r.v} defaultChecked={entry?.rating === r.v} className="sr-only" />
                <span className="text-base font-semibold text-fg num">{r.v}</span>
                <span className="text-xs text-muted">{r.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Select name="mood" label="Mood" options={MOOD_OPTIONS} defaultValue={entry?.mood ?? ""} />
        <Textarea
          name="review"
          label="Review"
          defaultValue={entry?.review ?? ""}
          placeholder="What went well, what didn't, and one thing to do differently tomorrow…"
          maxLength={20000}
        />
      </Card>

      {state.status === "error" && <Banner tone="danger">{state.message}</Banner>}

      <div className="flex items-center gap-3">
        <Button type="submit" loading={pending}>
          Save day
        </Button>
        <span role="status" className="inline-flex items-center gap-1 text-xs text-profit">
          {showSaved && (
            <>
              <Check aria-hidden className="size-3.5" /> Saved
            </>
          )}
        </span>
        {edited && !pending && <span className="text-xs text-subtle">Unsaved changes</span>}
      </div>
    </form>
  );
}
