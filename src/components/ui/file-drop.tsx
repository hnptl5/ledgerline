"use client";

import { useId, useState, type DragEvent } from "react";
import { FileUp } from "lucide-react";
import { cn } from "@/lib/cn";

/** Drag a CSV or click to choose. Parsing is up to the caller. */
export function FileDrop({ label, hint, onFile }: { label: string; hint?: string; onFile?: (f: File) => void }) {
  const id = useId();
  const [over, setOver] = useState(false);
  const [name, setName] = useState<string | null>(null);

  function take(f: File | undefined) {
    if (!f) return;
    setName(f.name);
    onFile?.(f);
  }

  return (
    <label
      htmlFor={id}
      onDragOver={(e: DragEvent) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e: DragEvent) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files[0]);
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed px-6 py-8 text-center",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus has-[:focus-visible]:outline-offset-2",
        over ? "border-accent bg-accent-soft" : "border-border bg-surface hover:border-border-input",
      )}
    >
      <FileUp aria-hidden className={cn("size-6", over ? "text-accent" : "text-muted")} />
      <span className="text-sm font-semibold text-fg">{name ?? label}</span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
      <input id={id} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => take(e.target.files?.[0])} />
    </label>
  );
}
