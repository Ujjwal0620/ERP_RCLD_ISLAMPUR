"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function SeedCatalogButton({ label = "Seed academic catalogue" }: { label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function seed() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/dev/seed-course-content", { method: "POST" });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string; courses?: number; subjects?: number; contents?: number };
      if (!response.ok || !data.ok) throw new Error(data.error || "SEED_FAILED");
      setMessage(`Seeded ${data.courses ?? 0} courses, ${data.subjects ?? 0} subjects, ${data.contents ?? 0} syllabi.`);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "SEED_FAILED");
    } finally {
      setBusy(false);
    }
  }
  return <div className="seed-catalog">
    <button type="button" className="secondary-action" disabled={busy} onClick={() => void seed()}>{busy ? "Seeding…" : label}</button>
    {message && <span className={message.startsWith("Seeded") ? "toast-message" : "form-error"}>{message}</span>}
  </div>;
}
