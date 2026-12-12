import type { SynopticReport, SynopticRow, SynopticSection } from "@/lib/reports/synoptic-report";

function esc(v: unknown) {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;");
}
function rs(v: number) {
  return `Rs. ${Math.round(Number(v || 0)).toLocaleString("en-IN")}`;
}
function pct(v: number) {
  return `${Math.round(Number(v || 0))}%`;
}

function rowCells(row: SynopticRow, kind: "normal" | "total" | "cum" | "gross") {
  const cls = kind;
  return `<tr class="${cls}">
    <td class="c sl">${row.sl ?? ""}</td>
    <td class="name">${esc(row.label)}</td>
    <td class="c">${row.target.targetedStudents}</td>
    <td class="r">${esc(rs(row.target.targetedAmount))}</td>
    <td class="c">${row.target.nonTargetedStudents}</td>
    <td class="r">${esc(rs(row.target.nonTargetedAmount))}</td>
    <td class="c">${row.target.totalStudents}</td>
    <td class="r">${esc(rs(row.target.totalAmount))}</td>
    <td class="c">${row.today.targetedStudents}</td>
    <td class="r">${esc(rs(row.today.targetedAmount))}</td>
    <td class="c">${row.today.nonTargetedStudents}</td>
    <td class="r">${esc(rs(row.today.nonTargetedAmount))}</td>
    <td class="c">${row.today.totalStudents}</td>
    <td class="r">${esc(rs(row.today.totalAmount))}</td>
    <td class="c">${row.totalCollection.targetedStudents}</td>
    <td class="r">${esc(rs(row.totalCollection.targetedAmount))}</td>
    <td class="c">${row.totalCollection.nonTargetedStudents}</td>
    <td class="r">${esc(rs(row.totalCollection.nonTargetedAmount))}</td>
    <td class="c">${row.totalCollection.totalStudents}</td>
    <td class="r">${esc(rs(row.totalCollection.totalAmount))}</td>
    <td class="c pct">${esc(pct(row.paidStudentPct))}</td>
    <td class="c pct">${esc(pct(row.paidAmountPct))}</td>
    <td class="r due">${esc(rs(row.dueAmount))}</td>
  </tr>`;
}

function sectionRows(section: SynopticSection, title: string) {
  const body = section.rows.map((r) => rowCells(r, "normal")).join("");
  const total = section.total ? rowCells(section.total, section.key === "office" ? "gross" : "total") : "";
  const cum = section.cumTotal ? rowCells(section.cumTotal, "cum") : "";
  return `<tr class="section-band"><td colspan="23">${esc(title)}</td></tr>${body}${total}${cum}`;
}

export function printSynopticReport(report: SynopticReport) {
  const win = window.open("", "_blank", "width=1400,height=900");
  if (!win) return;
  const dateLabel = (report.meta.asOfDate || report.meta.dateKey).split("-").reverse().join("-");
  const dayLabel = report.meta.mode === "daily" ? `Day ${Number((report.meta.asOfDate || report.meta.dateKey).slice(8, 10))}` : ((report.meta.asOfDate || "").slice(8,10) || report.meta.dayLabel);
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(report.meta.title)}</title>
  <style>
    @page { size: A4 landscape; margin: 8mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #1f2937; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .title { background: #b91c1c; color: #fff; padding: 10px 14px; font-size: 22px; font-weight: 800; text-align: center; letter-spacing: .3px; }
    .title-row { display:flex; gap:0; }
    .datebox { background:#b91c1c; color:#fff; min-width:140px; border-left:2px solid #fff; display:flex; flex-direction:column; justify-content:center; align-items:center; font-weight:700; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 9px; }
    th, td { border: 1px solid #94a3b8; padding: 3px 4px; }
    th { color:#fff; font-weight:700; }
    .head-dark { background:#8b2d2d; }
    .head-blue { background:#2b6cb0; }
    .head-green { background:#2f855a; }
    .head-amber { background:#c05621; }
    .sub th { font-size: 8px; line-height: 1.2; }
    .section-band td { background:#0b1f52; color:#fff; font-weight:800; font-size:10px; padding:5px 8px; }
    td.c { text-align:center; }
    td.r { text-align:right; font-variant-numeric: tabular-nums; white-space:nowrap; }
    td.name { font-weight:600; }
    tr.normal td { background:#fff; }
    tr.total td { background:#0f766e; color:#fff; font-weight:800; }
    tr.cum td { background:#0ea5b7; color:#fff; font-weight:800; }
    tr.gross td { background:#d97706; color:#fff; font-weight:800; }
    .recon { display:grid; grid-template-columns: 1.2fr 1fr 1fr 1fr 1fr 1fr; gap:8px; margin-top:10px; }
    .box { border:1px solid #94a3b8; padding:8px; min-height:52px; }
    .navy { background:#0b1f52; color:#fff; }
    .tan { background:#e2b07e; color:#3f2a00; }
    .good { background:#dcfce7; color:#166534; font-weight:800; }
    .bad { background:#fee2e2; color:#b91c1c; font-weight:800; }
    .small { font-size:10px; opacity:.9; }
    .big { font-size:16px; font-weight:800; margin-top:4px; }
    @media print { .no-print { display:none; } }
  </style>
</head>
<body>
  <div class="title-row">
    <div class="title" style="flex:1">${esc(report.meta.title)}</div>
    <div class="datebox"><div>${esc(dateLabel)}</div><div style="font-size:12px;margin-top:4px">${esc(dayLabel)}</div></div>
  </div>
  <table>
    <thead>
      <tr>
        <th class="head-dark" colspan="2">FACULTY / CATEGORY</th>
        <th class="head-blue" colspan="6">${report.meta.mode === "yearly" ? "YEARLY TARGET" : "MONTHLY TARGET"}</th>
        <th class="head-green" colspan="6">TODAY'S COLLECTION</th>
        <th class="head-amber" colspan="6">TOTAL COLLECTION</th>
        <th class="head-blue" colspan="3">PERCENTAGE &amp; DUE</th>
      </tr>
      <tr class="sub">
        <th class="head-dark">SL.</th><th class="head-dark">NAME OF FACULTY</th>
        <th class="head-blue">No. of Targeted Students</th><th class="head-blue">Targeted Amount</th><th class="head-blue">No. of Non-Targeted Students</th><th class="head-blue">Non-Targeted Amount</th><th class="head-blue">Total Students</th><th class="head-blue">Total Amount</th>
        <th class="head-green">No. of Targeted Students</th><th class="head-green">Targeted Amount</th><th class="head-green">No. of Non-Targeted Students</th><th class="head-green">Non-Targeted Amount</th><th class="head-green">Total Students</th><th class="head-green">Total Amount</th>
        <th class="head-amber">No. of Targeted Students</th><th class="head-amber">Targeted Amount</th><th class="head-amber">No. of Non-Targeted Students</th><th class="head-amber">Non-Targeted Amount</th><th class="head-amber">Total Students</th><th class="head-amber">Total Amount</th>
        <th class="head-blue">(%) Paid Student</th><th class="head-blue">(%) Paid Amount</th><th class="head-blue">Due Amount</th>
      </tr>
    </thead>
    <tbody>
      ${sectionRows(report.sections.diploma, "DIPLOMA STUDENT - TARGET")}
      ${sectionRows(report.sections.coding, "CODING STUDENT - TARGET")}
      ${sectionRows(report.sections.totalStudent, "TOTAL STUDENT - TARGET")}
      ${sectionRows(report.sections.office, "OFFICE - TARGET")}
      ${rowCells(report.grandTotal, "gross")}
    </tbody>
  </table>

  <div class="recon">
    <div class="box navy"><div class="small">${esc(dateLabel)}</div><div class="big">${esc(rs(report.reconciliation.grossTotalCollection))}</div><div style="margin-top:8px;font-weight:700">TODAY'S COLLECTION IN HAND: ${esc(rs(report.reconciliation.grossTodayCollection))}</div></div>
    <div class="box tan"><div class="small">Grand Total</div><div class="big">${esc(rs(report.reconciliation.grandTotal))}</div></div>
    <div class="box navy"><div class="small">Other Collection</div><div class="big">${esc(rs(report.reconciliation.otherCollection))}</div></div>
    <div class="box"><div class="small">Net Student Collection</div><div class="big">${esc(rs(report.reconciliation.netStudentCollection))}</div></div>
    <div class="box"><div class="small">Tally</div><div class="big">${esc(rs(report.reconciliation.tally))}</div></div>
    <div class="box ${report.reconciliation.balanced ? "good" : "bad"}"><div class="small">Difference</div><div class="big">${report.reconciliation.balanced ? "Rs. 0 (Balanced)" : esc(rs(report.reconciliation.difference))}</div></div>
  </div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`;
  win.document.open();
  win.document.write(html);
  win.document.close();
}
