"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { setTradePlaybook } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/display";
import { Checkbox, Select } from "@/components/ui/form";
import type { Playbook } from "@/lib/domain/types";

/** Which setup this trade was, and which of its entry criteria it met. */
export function PlaybookCard({
  tradeKey,
  playbooks,
  current,
  checks,
}: {
  tradeKey: string;
  playbooks: Playbook[];
  current?: Playbook;
  checks: string[];
}) {
  // An archived playbook still linked to this trade stays selectable.
  const options = current && !playbooks.some((p) => p.id === current.id) ? [...playbooks, current] : playbooks;
  const [id, setId] = useState(current?.id ?? "");
  const [met, setMet] = useState<Set<string>>(new Set(checks));
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const pb = options.find((p) => p.id === id);

  function save() {
    start(async () => {
      await setTradePlaybook(tradeKey, id || null, [...met]);
      setSaved(true);
    });
  }

  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg text-fg">Playbook</h2>
        <p className="text-sm text-muted">Which setup was this, and did it meet your criteria?</p>
      </div>
      {options.length === 0 ? (
        <p className="text-sm text-muted">
          No playbooks yet.{" "}
          <Link href="/playbooks/new" className="font-semibold text-accent hover:underline">
            Write your first setup
          </Link>{" "}
          to link trades to it.
        </p>
      ) : (
        <>
          <Select
            label="Setup"
            value={id}
            onChange={(e) => {
              setId(e.target.value);
              setMet(new Set());
              setSaved(false);
            }}
            options={[{ value: "", label: "None" }, ...options.map((p) => ({ value: p.id, label: p.name }))]}
          />
          {pb && pb.criteria.length > 0 && (
            <fieldset className="flex flex-col gap-2.5">
              <legend className="mb-2 text-sm font-medium text-fg">Entry criteria met</legend>
              {pb.criteria.map((c) => (
                <Checkbox
                  key={c.id}
                  label={c.text}
                  checked={met.has(c.id)}
                  onCheckedChange={(v) => {
                    setMet((m) => {
                      const n = new Set(m);
                      if (v === true) n.add(c.id);
                      else n.delete(c.id);
                      return n;
                    });
                    setSaved(false);
                  }}
                />
              ))}
            </fieldset>
          )}
          <div className="flex items-center gap-3">
            <Button variant="secondary" onClick={save} loading={pending}>
              Save playbook
            </Button>
            <span role="status" className="inline-flex items-center gap-1 text-xs text-profit">
              {saved && (
                <>
                  <Check aria-hidden className="size-3.5" /> Saved
                </>
              )}
            </span>
            {pb && (
              <Link href={`/playbooks/${pb.id}`} className="ml-auto text-sm text-accent hover:underline">
                View setup
              </Link>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
