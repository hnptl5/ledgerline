"use client";

import { useTransition } from "react";
import { Trash2 } from "lucide-react";
import { removeSampleData } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose } from "@/components/ui/overlay";

export function ClearSampleButton({ name }: { name: string }) {
  const [pending, start] = useTransition();
  return (
    <Dialog
      trigger={
        <Button variant="secondary" size="sm" loading={pending} icon={<Trash2 aria-hidden className="size-4" />}>
          Clear sample trades
        </Button>
      }
      title="Clear sample trades?"
      description={`This removes the made-up trades from ${name}. Your imported trades stay.`}
    >
      <div className="flex justify-end gap-2">
        <DialogClose asChild>
          <Button variant="ghost">Cancel</Button>
        </DialogClose>
        <DialogClose asChild>
          <Button variant="danger" onClick={() => start(() => removeSampleData())}>
            Clear sample trades
          </Button>
        </DialogClose>
      </div>
    </Dialog>
  );
}
