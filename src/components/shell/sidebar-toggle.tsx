"use client";

import { useEffect, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

/** Collapses the desktop sidebar to icons and back; remembered in this browser. */
export function SidebarToggle() {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => setCollapsed(document.documentElement.dataset.sidebar === "collapsed"), []);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    if (next) document.documentElement.dataset.sidebar = "collapsed";
    else delete document.documentElement.dataset.sidebar;
    try {
      localStorage.setItem("ll-sidebar", next ? "collapsed" : "open");
    } catch {}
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
