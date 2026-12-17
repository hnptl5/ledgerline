"use client";

import { useCallback, useSyncExternalStore } from "react";

/*
 * A small setting kept in this browser's localStorage (menu collapsed, theme,
 * open positions expanded). Read without a render-time mismatch: the server
 * and first paint use `fallback`, then the saved value.
 */
const EVENT = "ll-pref";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function usePref(key: string, fallback: string): [string, (v: string) => void] {
  const subscribe = useCallback((cb: () => void) => {
    const on = (e: Event) => (!(e instanceof StorageEvent) || e.key === key) && cb();
    window.addEventListener("storage", on);
    window.addEventListener(EVENT, on);
    return () => {
      window.removeEventListener("storage", on);
      window.removeEventListener(EVENT, on);
    };
  }, [key]);
  const value = useSyncExternalStore(subscribe, () => read(key) ?? fallback, () => fallback);
  const set = useCallback(
    (v: string) => {
      try {
        localStorage.setItem(key, v);
      } catch {}
      window.dispatchEvent(new Event(EVENT));
    },
    [key],
  );
  return [value, set];
}
