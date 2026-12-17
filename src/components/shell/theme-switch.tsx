"use client";

import { useEffect } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { usePref } from "@/lib/use-pref";

type Pref = "dark" | "light" | "system";
const NEXT: Record<Pref, Pref> = { dark: "light", light: "system", system: "dark" };
const LABEL: Record<Pref, string> = { dark: "Dark", light: "Light", system: "Same as this computer" };

function apply(pref: Pref) {
  const light = pref === "light" || (pref === "system" && matchMedia("(prefers-color-scheme: light)").matches);
  document.documentElement.dataset.theme = light ? "light" : "dark";
}

/** Cycles dark → light → same as the computer. Remembered in this browser. */
export function ThemeSwitch() {
  const [raw, setRaw] = usePref("ll-theme", "dark");
  const pref: Pref = raw === "light" || raw === "system" ? raw : "dark";
  // <html data-theme> is set before paint by the root layout's script; here it changes on a click,
  // or when the computer switches while following it.
  useEffect(() => {
    if (pref !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: light)");
    const on = () => apply("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [pref]);
  const Icon = pref === "light" ? Sun : pref === "system" ? Monitor : Moon;
  return (
    <button
      type="button"
      onClick={() => {
        apply(NEXT[pref]);
        setRaw(NEXT[pref]);
      }}
      aria-label={`Theme: ${LABEL[pref]}. Switch to ${LABEL[NEXT[pref]]}`}
      title={`Theme: ${LABEL[pref]}`}
      className="grid size-10 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-raised hover:text-fg"
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );
}
