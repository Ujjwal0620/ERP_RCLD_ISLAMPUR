"use client";

export default function SidebarBackdrop() {
  return <button type="button" className="sidebar-backdrop" aria-label="Close navigation" onClick={() => document.querySelector(".erp-shell")?.classList.remove("sidebar-open")} />;
}
