"use client";

import { useActionState } from "react";
import Link from "next/link";
import { importCsv, type ImportState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { FileDrop } from "@/components/ui/file-drop";
import { Banner } from "@/components/ui/feedback";

const COPY: Record<string, { label: string; hint: string }> = {
  delta_india: {
    label: "Drop your Delta India trade history CSV here, or click to choose",
    hint: "On Delta India: Transaction Log → Trade History → download. Fill IDs match the API, so nothing is counted twice.",
  },
  robinhood_csv: {
    label: "Drop your Robinhood account activity report here, or click to choose",
    hint: "In Robinhood: Account → Reports and statements → Reports → Account activity (CSV). Stocks and options; re-importing never doubles a trade.",
  },
  default: {
    label: "Drop your thinkorswim Account Statement CSV here, or click to choose",
    hint: "In thinkorswim: Monitor → Account Statement → export. We read the trades, fees and expirations; nothing else.",
  },
};

export function ImportForm({ connector }: { connector: string }) {
  const copy = COPY[connector] ?? COPY.default;
  const [state, action, pending] = useActionState<ImportState, FormData>(importCsv, { status: "idle" });
  return (
    <form suppressHydrationWarning action={action} className="flex flex-col gap-4">
      <FileDrop
        name="file"
        label={copy.label}
        hint={copy.hint}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={pending}>
          {pending ? "Importing" : "Import trades"}
        </Button>
        <p className="text-xs text-subtle">Importing the same file twice is safe: trades we already have are skipped.</p>
      </div>
      <div aria-live="polite">
        {state.status === "error" && <Banner tone="danger">{state.message}</Banner>}
        {state.status === "done" && (
          <div className="flex flex-col gap-2">
            <Banner tone="info" action={<Link href="/trades" className="text-sm font-semibold text-accent hover:underline">See trades</Link>}>
              {state.fileName}: {state.found} fills found, {state.added} new
              {state.duplicates > 0 && `, ${state.duplicates} already imported`}.
            </Banner>
            {state.warnings.map((w) => (
              <Banner key={w} tone="warning">
                {w}
              </Banner>
            ))}
          </div>
        )}
      </div>
    </form>
  );
}
