"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatINR } from "@/lib/format";

type Plan = {
  courseFeeTotal: number;
  discount: number;
  admissionFee: number;
  registrationFee: number;
  idCardFee: number;
  installmentCount: number;
  installmentAmount: number;
};

export default function StudentFeePlanEditor({ stCode, initial }: { stCode: string; initial: Plan | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [plan, setPlan] = useState<Plan>({
    courseFeeTotal: initial?.courseFeeTotal ?? 0,
    discount: initial?.discount ?? 0,
    admissionFee: initial?.admissionFee ?? 0,
    registrationFee: initial?.registrationFee ?? 0,
    idCardFee: initial?.idCardFee ?? 0,
    installmentCount: initial?.installmentCount ?? 0,
    installmentAmount: initial?.installmentAmount ?? 0
  });

  const numberField = (key: keyof Plan, label: string, min = 0) => (
    <label key={key}>{label}<input type="number" min={min} value={plan[key] || ""} onChange={(event) => setPlan({ ...plan, [key]: Number(event.target.value) })} /></label>
  );

  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/students/${encodeURIComponent(stCode)}/fees`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "plan", ...plan })
      });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error || "PLAN_SAVE_FAILED");
      setMessage("Fee plan saved.");
      setOpen(false);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "PLAN_SAVE_FAILED");
    } finally {
      setBusy(false);
    }
  }

  return <section className="erp-card fee-plan-editor">
    <div className="erp-card-head">
      <div><h2>Fee Plan</h2><p>Configure the course fee, discount and institute extras for this student.</p></div>
      <button type="button" className="secondary-action" onClick={() => setOpen((value) => !value)}>{open ? "Close" : "Edit Plan"}</button>
    </div>
    <div className="fee-summary-meta">
      <span>Course fee {formatINR(plan.courseFeeTotal)}</span>
      <span>Discount {formatINR(plan.discount)}</span>
      <span>Admission {formatINR(plan.admissionFee)}</span>
      <span>Registration {formatINR(plan.registrationFee)}</span>
      <span>ID card {formatINR(plan.idCardFee)}</span>
      <span>{plan.installmentCount} × {formatINR(plan.installmentAmount)}</span>
    </div>
    {open && <>
      <div className="student-form-grid">
        {numberField("courseFeeTotal", "Course fee (₹)")}
        {numberField("discount", "Discount (₹)")}
        {numberField("admissionFee", "Admission fee (₹)")}
        {numberField("registrationFee", "Registration fee (₹)")}
        {numberField("idCardFee", "ID card fee (₹)")}
        {numberField("installmentCount", "Installment count")}
        {numberField("installmentAmount", "Installment amount (₹)")}
      </div>
      {message && <p className={message.includes("saved") ? "toast-message" : "form-error"}>{message}</p>}
      <div className="form-actions"><button type="button" className="primary-action" disabled={busy} onClick={() => void save()}>Save plan</button></div>
    </>}
  </section>;
}
