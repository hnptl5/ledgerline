"use client";

import { useId, useRef, useState, type DragEvent } from "react";
import { FileUp } from "lucide-react";
import { cn } from "@/lib/cn";

/** Drag a CSV or click to choose. With `name`, the file posts with its form. */
export function FileDrop({
  label,
  hint,
  name,
  onFile,
}: {
  label: string;
  hint?: string;
  name?: string;
  onFile?: (f: File) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);

  function take(f: File | undefined) {
    if (!f) return;
    setChosen(f.name);
    onFile?.(f);
  }

  return (
    <label suppressHydrationWarning
      htmlFor={id}
      onDragOver={(e: DragEvent) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e: DragEvent) => {
        e.preventDefault();
        setOver(false);
        if (input.current && e.dataTransfer.files.length) input.current.files = e.dataTransfer.files;
        take(e.dataTransfer.files[0]);
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed px-6 py-8 text-center",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus has-[:focus-visible]:outline-offset-2",
        over ? "border-accent bg-accent-soft" : "border-border bg-surface hover:border-border-input",
      )}
    >
      <FileUp aria-hidden className={cn("size-6", over ? "text-accent" : "text-muted")} />
      <span className="break-all text-sm font-semibold text-fg">{chosen ?? label}</span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
      <input suppressHydrationWarning
        ref={input}
        id={id}
        name={name}
        type="file"
        accept=".csv,text/csv"
        className="sr-only"
        onChange={(e) => take(e.target.files?.[0])}
      />
    </label>
  );
}
