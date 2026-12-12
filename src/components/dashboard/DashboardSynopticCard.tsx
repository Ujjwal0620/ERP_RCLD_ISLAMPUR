import { istDateKey } from "@/lib/ist-date";
import { loadSynopticReport } from "@/lib/reports/synoptic-report";

const rs = (v: number) => `Rs. ${Math.round(Number(v || 0)).toLocaleString("en-IN")}`;

export default async function DashboardSynopticCard() {
  const today = istDateKey(new Date());
  const month = today.slice(0, 7);
  let report: Awaited<ReturnType<typeof loadSynopticReport>> | null = null;
  try {
    report = await loadSynopticReport({ mode: "monthly", month, date: today, batchType: "all" });
  } catch {
    return null;
  }

  const cards = [
    { label: "Monthly Target", value: rs(report.grandTotal.target.totalAmount), sub: `${report.grandTotal.target.totalStudents} students` },
    { label: "Today's Collection", value: rs(report.grandTotal.today.totalAmount), sub: `${report.grandTotal.today.totalStudents} students` },
    { label: "Total Collection", value: rs(report.grandTotal.totalCollection.totalAmount), sub: `${report.grandTotal.totalCollection.totalStudents} students` },
    { label: "Due Amount", value: rs(report.grandTotal.dueAmount), sub: `${report.grandTotal.paidAmountPct}% amount collected` },
  ];

  return (
    <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 16, padding: 18, display: "grid", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#b91c1c", letterSpacing: ".08em" }}>SYNOPTIC TARGET (LIVE)</div>
          <h2 style={{ margin: "4px 0", fontSize: 22, color: "#0f172a" }}>{report.meta.title}</h2>
          <p style={{ margin: 0, color: "#475569" }}>Faculty-wise monthly target vs collection snapshot. Open full report for Daily/Monthly/Yearly, office targets, print and Excel.</p>
        </div>
        <a href="/dashboard/reports/synoptic" style={{ background: "#b91c1c", color: "#fff", padding: "10px 14px", borderRadius: 10, textDecoration: "none", fontWeight: 700 }}>Open Full Synoptic Report</a>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
        {cards.map((card) => (
          <div key={card.label} style={{ border: "1px solid #e2e8f0", borderRadius: 12, padding: 14, background: "#fafafa" }}>
            <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700 }}>{card.label}</div>
            <div style={{ marginTop: 8, fontSize: 24, fontWeight: 800, color: "#0f172a" }}>{card.value}</div>
            <div style={{ marginTop: 4, fontSize: 12, color: "#475569" }}>{card.sub}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
        <div style={{ padding: 12, borderRadius: 10, background: "#eff6ff", color: "#1e40af" }}><b>Diploma Total:</b> {rs(report.sections.diploma.total?.totalCollection.totalAmount ?? 0)} / {rs(report.sections.diploma.total?.target.totalAmount ?? 0)}</div>
        <div style={{ padding: 12, borderRadius: 10, background: "#ecfdf5", color: "#166534" }}><b>Coding+School Cum Total:</b> {rs(report.sections.coding.cumTotal?.totalCollection.totalAmount ?? 0)} / {rs(report.sections.coding.cumTotal?.target.totalAmount ?? 0)}</div>
        <div style={{ padding: 12, borderRadius: 10, background: "#fff7ed", color: "#9a3412" }}><b>Office Total:</b> {rs(report.sections.office.total?.totalCollection.totalAmount ?? 0)} / {rs(report.sections.office.total?.target.totalAmount ?? 0)}</div>
        <div style={{ padding: 12, borderRadius: 10, background: report.reconciliation.balanced ? "#dcfce7" : "#fee2e2", color: report.reconciliation.balanced ? "#166534" : "#b91c1c" }}><b>Reconciliation:</b> {report.reconciliation.balanced ? "Rs. 0 (Balanced)" : rs(report.reconciliation.difference)}</div>
      </div>
    </section>
  );
}
