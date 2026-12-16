"use client";

import { useEffect, useState, useTransition } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { captionShot, removeShot, uploadShot } from "@/app/actions";
import { cn } from "@/lib/cn";
import { Button, IconButton } from "./button";
import { Card } from "./display";
import { Banner } from "./feedback";
import { Input } from "./form";
import { Dialog, DialogClose } from "./overlay";
import { SHOT_MAX_BYTES, SHOT_MAX_SIDE, SHOTS_PER_ITEM } from "@/lib/domain/images";
import type { Screenshot } from "@/lib/domain/types";

const src = (id: string) => `/api/shots/${id}`;

/** Shrink to SHOT_MAX_SIDE and re-encode (WebP, else JPEG) so uploads stay small and drop hidden metadata. */
async function shrink(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, SHOT_MAX_SIDE / Math.max(bmp.width, bmp.height));
  const width = Math.max(1, Math.round(bmp.width * scale));
  const height = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, width, height);
  bmp.close();
  const encode = (type: string, q: number) => new Promise<Blob | null>((ok) => canvas.toBlob(ok, type, q));
  for (const [type, q] of [["image/webp", 0.88], ["image/webp", 0.7], ["image/jpeg", 0.8], ["image/jpeg", 0.6]] as const) {
    const blob = await encode(type, q);
    if (blob && blob.type === type && blob.size <= SHOT_MAX_BYTES) return { blob, width, height };
  }
  throw new Error("too large");
}

/** Screenshots on a trade (`tradeKey`) or a journal day (`day`). Drop, choose or paste images. */
export function Screenshots({ target, shots, title = "Screenshots" }: { target: { tradeKey: string } | { day: string }; shots: Screenshot[]; title?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(0);
  const [over, setOver] = useState(false);
  const full = shots.length >= SHOTS_PER_ITEM;

  async function add(files: File[]) {
    setError(null);
    const imgs = files.filter((f) => /^image\/(png|jpeg|webp|gif|bmp)$/.test(f.type)).slice(0, SHOTS_PER_ITEM - shots.length);
    if (!imgs.length) {
      setError(files.length ? "Use a PNG, JPEG or WebP image." : null);
      return;
    }
    setBusy((n) => n + imgs.length);
    for (const f of imgs) {
      try {
        const { blob, width, height } = await shrink(f);
        const fd = new FormData();
        fd.set("file", new File([blob], "shot", { type: blob.type }));
        fd.set("width", String(width));
        fd.set("height", String(height));
        if ("tradeKey" in target) fd.set("tradeKey", target.tradeKey);
        else fd.set("day", target.day);
        const r = await uploadShot(fd);
        if (!r.ok) setError(r.message);
      } catch {
        setError("That image couldn't be read or shrunk. Try another file.");
      } finally {
        setBusy((n) => n - 1);
      }
    }
  }

  // Paste anywhere on the page (not into a text box) adds the clipboard image.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, [contenteditable=true]") || full) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) {
        e.preventDefault();
        add(files);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  });

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg text-fg">{title}</h2>
        <span className="text-xs text-subtle num" aria-live="polite">
          {busy > 0 ? `Uploading ${busy}…` : `${shots.length} of ${SHOTS_PER_ITEM}`}
        </span>
      </div>

      {shots.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shots.map((s, i) => (
            <li key={s.id} className="flex min-w-0 flex-col gap-1.5">
              <Dialog
                size="wide"
                title={s.caption || `Screenshot ${i + 1}`}
                trigger={
                  <button
                    suppressHydrationWarning
                    type="button"
                    className="block overflow-hidden rounded-md border border-border bg-surface-sunken hover:border-border-input"
                    aria-label={`Open ${s.caption || `screenshot ${i + 1}`} full size`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- private, owner-only images; no optimiser */}
                    <img src={src(s.id)} width={s.width} height={s.height} loading="lazy" alt="" className="aspect-video w-full object-cover object-left-top" />
                  </button>
                }
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src(s.id)} width={s.width} height={s.height} alt={s.caption || `Screenshot ${i + 1}`} className="h-auto w-full rounded-md" />
                <ShotTools shot={s} onError={setError} />
              </Dialog>
              <span className="truncate text-xs text-muted">{s.caption || <span className="text-subtle">No caption</span>}</span>
            </li>
          ))}
        </ul>
      )}

      {!full && (
        <label
          suppressHydrationWarning
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            add([...e.dataTransfer.files]);
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed px-4 py-5 text-center",
            "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus has-[:focus-visible]:outline-offset-2",
            over ? "border-accent bg-accent-soft" : "border-border bg-surface hover:border-border-input",
          )}
        >
          <ImagePlus aria-hidden className={cn("size-5", over ? "text-accent" : "text-muted")} />
          <span className="text-sm font-semibold text-fg">Add a chart screenshot</span>
          <span className="text-xs text-muted">Drop, choose, or paste with Ctrl+V. Shrunk to {SHOT_MAX_SIDE}px before upload.</span>
          <input
            suppressHydrationWarning
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="sr-only"
            onChange={(e) => {
              add([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
      )}
      {error && <Banner tone="danger">{error}</Banner>}
      {busy === 0 && shots.length === 0 && !error && <p className="text-xs text-subtle">Only you can see them.</p>}
    </Card>
  );
}

function ShotTools({ shot, onError }: { shot: Screenshot; onError: (m: string | null) => void }) {
  const [caption, setCaption] = useState(shot.caption);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  return (
    <form
      suppressHydrationWarning
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(() => captionShot(shot.id, caption));
      }}
    >
      <div className="min-w-48 flex-1">
        <Input label="Caption" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} placeholder="e.g. Entry on the 5-min break" />
      </div>
      <Button type="submit" variant="secondary" loading={pending} disabled={caption === shot.caption}>
        Save caption
      </Button>
      {confirm ? (
        <span className="flex items-center gap-2">
          <Button type="button" variant="ghost" onClick={() => setConfirm(false)}>
            Keep
          </Button>
          <DialogClose asChild>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                onError(null);
                start(() => removeShot(shot.id));
              }}
            >
              Delete for good
            </Button>
          </DialogClose>
        </span>
      ) : (
        <IconButton type="button" label="Delete screenshot" onClick={() => setConfirm(true)}>
          <Trash2 aria-hidden className="size-4" />
        </IconButton>
      )}
    </form>
  );
}
