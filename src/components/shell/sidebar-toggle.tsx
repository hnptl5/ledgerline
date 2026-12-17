"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { usePref } from "@/lib/use-pref";

/** Collapses the desktop sidebar to icons and back; remembered in this browser. */
export function SidebarToggle() {
  const [pref, setPref] = usePref("ll-sidebar", "open");
  const collapsed = pref === "collapsed";
  // <html data-sidebar> is set before paint by the root layout's script, and changed here only on a click.
  const toggle = () => {
    if (collapsed) delete document.documentElement.dataset.sidebar;
    else document.documentElement.dataset.sidebar = "collapsed";
    setPref(collapsed ? "open" : "collapsed");
  };
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={collapsed ? "Expand menu" : "Collapse menu to icons"}
      title={collapsed ? "Expand menu" : "Collapse menu"}
      className="grid size-9 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-raised hover:text-fg"
    >
      <Icon aria-hidden className="size-4" />
    </button>
  );
}
