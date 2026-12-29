import Link from "next/link";

const reports = [
  {
    href: "/dashboard/reports/synoptic",
    title: "Synoptic Target Report",
    description: "Daily / monthly / yearly faculty-wise target vs collection sheet with office targets, reconciliation, print and Excel export.",
    badge: "Live",
  },
  {
    href: "/dashboard/reports/teacher-batch-attendance",
    title: "Teacher Batch & Attendance Register",
    description: "Teacher, date and category filters with a side-by-side daily attendance spreadsheet, print view and Excel export.",
    badge: "Live",
  },
];

export default function Page() {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#2563eb", letterSpacing: ".08em" }}>INSTITUTE INTELLIGENCE</div>
        <h1 style={{ margin: "4px 0", fontSize: 30, color: "#0f172a" }}>Reports & Analytics</h1>
        <p style={{ margin: 0, color: "#475569" }}>Live operational reports from verified ERP records.</p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
        {reports.map((report) => (
          <Link key={report.href} href={report.href} style={{ textDecoration: "none", background: "#fff", border: "1px solid #e2e8f0", borderRadius: 16, padding: 20, display: "block" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
              <h2 style={{ margin: 0, color: "#0f172a", fontSize: 20 }}>{report.title}</h2>
              <span style={{ background: "#dcfce7", color: "#166534", fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 999 }}>{report.badge}</span>
            </div>
            <p style={{ margin: "10px 0 0", color: "#475569", lineHeight: 1.5 }}>{report.description}</p>
            <div style={{ marginTop: 14, color: "#b91c1c", fontWeight: 700 }}>Open report →</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
