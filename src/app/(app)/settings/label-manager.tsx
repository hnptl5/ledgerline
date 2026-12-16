"use client";

import { useState, useTransition } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { deleteLabel, renameLabel, type SettingsState } from "@/app/actions";
import { Button, IconButton } from "@/components/ui/button";
import { Card } from "@/components/ui/display";
import { Input } from "@/components/ui/form";
import { Banner } from "@/components/ui/feedback";
import { Dialog, DialogClose } from "@/components/ui/overlay";

type Label = { name: string; trades: number };

/** Rename (or merge, by renaming to an existing name) and delete tags or mistakes across every trade. */
export function LabelManager({ kind, labels }: { kind: "tags" | "mistakes"; labels: Label[] }) {
  const title = kind === "tags" ? "Tags" : "Mistakes";
  const noun = kind === "tags" ? "tag" : "mistake";
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState<SettingsState>({ status: "idle" });
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<SettingsState>) =>
    start(async () => {
      const r = await fn();
      setResult(r);
      if (r.status === "saved") setEditing(null);
    });

  return (
    <Card className="flex flex-col gap-1 p-0 md:p-0">
      <div className="px-4 pt-4 md:px-5">
        <h2 className="text-lg text-fg">{title}</h2>
        <p className="text-sm text-muted">
          Changes apply to every trade in all your accounts. Rename one to an existing name to merge the two.
        </p>
      </div>
      {result.status !== "idle" && (
        <div className="px-4 pt-2 md:px-5">
          <Banner tone={result.status === "error" ? "danger" : "info"}>{result.message}</Banner>
        </div>
      )}
      {labels.length === 0 ? (
        <p className="px-4 pb-4 pt-2 text-sm text-subtle md:px-5">No {noun}s used yet. Add them on a trade&apos;s page or in bulk from Trades.</p>
      ) : (
        <ul className="mt-2">
          {labels.map((l) => (
            <li key={l.name} className="border-t border-border px-4 py-2.5 md:px-5">
              {editing === l.name ? (
                <form
                  suppressHydrationWarning
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(() => renameLabel(kind, l.name, draft));
                  }}
                >
                  <div className="min-w-48 flex-1">
                    <Input label={`New name for ${l.name}`} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={60} autoFocus list={`${kind}-names`} />
                  </div>
                  <Button type="submit" size="sm" loading={pending}>
                    Rename
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 break-words text-sm text-fg">
                    {l.name}{" "}
                    <span className="text-xs text-subtle num">
                      · {l.trades} trade{l.trades === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <IconButton
                      size="sm"
                      label={`Rename ${l.name}`}
                      onClick={() => {
                        setDraft(l.name);
                        setEditing(l.name);
                        setResult({ status: "idle" });
                      }}
                    >
                      <Pencil aria-hidden className="size-4" />
                    </IconButton>
                    <Dialog
                      trigger={
                        <IconButton size="sm" label={`Delete ${l.name}`}>
                          <Trash2 aria-hidden className="size-4" />
                        </IconButton>
                      }
                      title={`Delete “${l.name}”?`}
                      description={`It's taken off ${l.trades} trade${l.trades === 1 ? "" : "s"}. The trades themselves, and their notes, stay.`}
                    >
                      <div className="flex justify-end gap-2">
                        <DialogClose asChild>
                          <Button variant="ghost">Cancel</Button>
                        </DialogClose>
                        <DialogClose asChild>
                          <Button variant="danger" onClick={() => run(() => deleteLabel(kind, l.name))}>
                            Delete {noun}
                          </Button>
                        </DialogClose>
                      </div>
                    </Dialog>
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <datalist id={`${kind}-names`}>
        {labels.map((l) => (
          <option key={l.name} value={l.name} />
        ))}
      </datalist>
    </Card>
  );
}
