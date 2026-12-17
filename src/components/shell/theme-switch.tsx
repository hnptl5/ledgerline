"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

type Pref = "dark" | "light" | "system";
const NEXT: Record<Pref, Pref> = { dark: "light", light: "system", system: "dark" };
const LABEL: Record<Pref, string> = { dark: "Dark", light: "Light", system: "Same as this computer" };

function apply(pref: Pref) {
  const light = pref === "light" || (pref === "system" && matchMedia("(prefers-color-scheme: light)").matches);
  document.documentElement.dataset.theme = light ? "light" : "dark";
}

/** Cycles dark → light → same as the computer. Remembered in this browser. */
export function ThemeSwitch() {
  const [pref, setPref] = useState<Pref>("dark");
  useEffect(() => {
    const saved = localStorage.getItem("ll-theme");
    if (saved === "light" || saved === "system") setPref(saved);
  }, []);
  useEffect(() => {
    if (pref !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: light)");
    const on = () => apply("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [pref]);
  const change = () => {
    const next = NEXT[pref];
    setPref(next);
    apply(next);
    try {
      localStorage.setItem("ll-theme", next);
    } catch {}
  };
  const Icon = pref === "light" ? Sun : pref === "system" ? Monitor : Moon;
  return (
    <button
      type="button"
      onClick={change}
      aria-label={`Theme: ${LABEL[pref]}. Switch to ${LABEL[NEXT[pref]]}`}
      title={`Theme: ${LABEL[pref]}`}
      className="grid size-10 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-raised hover:text-fg"
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );
}
