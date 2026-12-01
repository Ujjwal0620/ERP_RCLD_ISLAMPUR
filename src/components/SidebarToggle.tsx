"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

export default function SidebarToggle() {
  const toggle = () => {
    const shell = document.querySelector(".erp-shell");
    if (!shell) return;
    if (window.matchMedia("(max-width: 900px)").matches) shell.classList.toggle("sidebar-open");
    else shell.classList.toggle("sidebar-collapsed");
  };
  return <button type="button" className="sidebar-toggle" aria-label="Toggle navigation" onClick={toggle}><PanelLeftClose size={16} className="sidebar-toggle-close" /><PanelLeftOpen size={16} className="sidebar-toggle-open" /></button>;
}
