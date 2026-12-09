/**
 * Standalone printable Batch Sheet (A4 landscape).
 *
 * IMPORTANT: every date field on this sheet is intentionally BLANK. The header,
 * the five attendance columns and the signature footer only render the label
 * plus a write-in line so faculty can fill the dates by hand. No "printed on"
 * timestamp is ever rendered.
 *
 * This module has no dashboard/sidebar dependency and never reads or writes
 * ERP data; the caller supplies the already-loaded roster.
 */

export type PrintBatchSheetFee = {
  totalFees?: number;
  totalPaid?: number;
  totalDueFees?: number;
  monthlyInstallment?: number;
  monthlyFeesDue?: number;
  previousDue?: number;
  dueTillNow?: number;
  // Legacy aliases still accepted from older callers.
  totalFee?: number;
  paid?: number;
  due?: number;
  monthlyDueTotal?: number;
  feeStatus?: string;
};

export type PrintBatchSheetStudent = {
  name: string;
  studentCode?: string;
  stCode?: string;
  formNo?: string;
  mobile: string;
  course: string;
  fee: PrintBatchSheetFee;
  movementTag?: string;
};

export type PrintBatchSheetBatch = {
  code: string;
  name: string;
  courseCode: string;
  courseName: string;
  facultyDisplay: string;
  series: string[];
  timingSummary: string;
  capacity: number;
  room?: string;
};

export type PrintBatchSheetTotals = {
  totalFees?: number;
  totalPaid?: number;
  totalDueFees?: number;
  monthlyFeesDue?: number;
  previousDue?: number;
  dueTillNow?: number;
  // Legacy aliases.
  totalFee?: number;
  paid?: number;
  due?: number;
  monthlyDue?: number;
};

export type PrintBatchSheetInput = {
  batch: PrintBatchSheetBatch;
  students: PrintBatchSheetStudent[];
  totals: PrintBatchSheetTotals;
};

const esc = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char] || char));

function inr(value: unknown): string {
  const amount = Number(value ?? 0);
  const safe = Number.isFinite(amount) ? amount : 0;
  return `&#8377;${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.round(safe))}`;
}

const totalFeesOf = (fee: PrintBatchSheetFee) => Number(fee.totalFees ?? fee.totalFee ?? 0);
const totalDueOf = (fee: PrintBatchSheetFee) => Number(fee.totalDueFees ?? fee.due ?? 0);
const monthlyDueOf = (fee: PrintBatchSheetFee) => Number(fee.monthlyFeesDue ?? 0);
const previousDueOf = (fee: PrintBatchSheetFee) => Number(fee.previousDue ?? 0);
const dueTillNowOf = (fee: PrintBatchSheetFee) =>
  Number(fee.dueTillNow ?? Math.min(totalDueOf(fee), previousDueOf(fee) + monthlyDueOf(fee)));

const BLANK_DATE = `<span class="blank-date">Date: ____________________</span>`;

export function buildBatchSheetHtml(input: PrintBatchSheetInput): string {
  const { batch, students } = input;
  const totals = {
    totalFees: Number(input.totals.totalFees ?? input.totals.totalFee ?? 0),
    totalPaid: Number(input.totals.totalPaid ?? input.totals.paid ?? 0),
    totalDueFees: Number(input.totals.totalDueFees ?? input.totals.due ?? 0),
    monthlyFeesDue: Number(input.totals.monthlyFeesDue ?? 0),
    previousDue: Number(input.totals.previousDue ?? 0),
    dueTillNow: Number(input.totals.dueTillNow ?? 0),
  };
  const courseDisplay = (() => {
    const code = String(batch.courseCode || "").trim();
    const name = String(batch.courseName || "").trim();
    if (!code) return name || "—";
    if (!name || name.toLowerCase() === code.toLowerCase()) return code;
    return `${code} · ${name}`;
  })();
  const series = batch.series.length ? batch.series.join(", ") : "—";

  const studentRows = students.length
    ? students.map((student, index) => {
        const code = String(student.studentCode || student.stCode || student.formNo || "").trim() || "—";
        return `<tr>
        <td class="center">${index + 1}</td>
        <td class="code">${esc(code)}</td>
        <td>
          <span class="student-name">${esc(student.name)}</span>
          ${student.movementTag ? `<span class="movement-tag">${esc(student.movementTag)}</span>` : ""}
        </td>
        <td class="center">${esc(student.mobile || "—")}</td>
        ${[0, 1, 2, 3, 4].map(() => `<td class="attendance-cell"></td>`).join("")}
        <td class="num">${inr(totalFeesOf(student.fee))}</td>
        <td class="num">${inr(monthlyDueOf(student.fee))}</td>
        <td class="num">${inr(previousDueOf(student.fee))}</td>
        <td class="num ${dueTillNowOf(student.fee) > 0 ? "due" : ""}">${inr(dueTillNowOf(student.fee))}</td>
        <td class="num ${totalDueOf(student.fee) > 0 ? "due" : ""}">${inr(totalDueOf(student.fee))}</td>
        <td class="remark-cell"></td>
      </tr>`;
      }).join("\n")
    : `<tr><td colspan="15" class="center empty">No students assigned to this batch.</td></tr>`;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Batch Sheet - ${esc(batch.code || batch.name)}</title>
<style>
  @page { size: A4 landscape; margin: 8mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; color: #0f172a; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 10px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  #batch-sheet { padding: 2px; }
  .header { border: 1.4px solid #1e293b; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; }
  .header-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
  .institute { font-size: 16px; font-weight: 800; letter-spacing: .4px; }
  .institute small { display: block; font-size: 10px; font-weight: 700; letter-spacing: .6px; color: #334155; text-transform: uppercase; margin-top: 2px; }
  .batch-title { text-align: right; font-size: 11px; font-weight: 700; }
  .batch-title span { display: block; font-weight: 400; color: #334155; margin-top: 2px; }
  .meta { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0; border: 1px solid #94a3b8; margin-top: 8px; }
  .meta > div { border-right: 1px solid #94a3b8; border-bottom: 1px solid #94a3b8; padding: 5px 7px; min-height: 34px; }
  .meta > div:nth-child(4n) { border-right: 0; }
  .meta > div:nth-last-child(-n+4) { border-bottom: 0; }
  .meta b { display: block; font-size: 8px; text-transform: uppercase; letter-spacing: .5px; color: #475569; margin-bottom: 2px; }
  .meta span { font-size: 10.5px; font-weight: 600; }
  .blank-date { display: inline-block; min-width: 160px; letter-spacing: .5px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td { border: 1px solid #1e293b; padding: 4px 4px; vertical-align: middle; }
  th { background: #e2e8f0; font-size: 8px; text-transform: uppercase; letter-spacing: .3px; text-align: left; }
  td { height: 25px; font-size: 9px; }
  .center { text-align: center; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .code { font-family: "Courier New", ui-monospace, monospace; font-weight: 700; font-size: 9.5px; letter-spacing: .2px; }
  .due { font-weight: 800; color: #b91c1c; }
  .student-name { font-weight: 700; }
  .movement-tag { display: block; font-size: 7.5px; font-weight: 700; color: #3730a3; margin-top: 2px; }
  .attendance-cell { height: 28px; }
  .remark-cell { min-width: 60px; }
  .empty { padding: 14px; color: #64748b; }
  .date-col { text-align: center; font-size: 7.5px; line-height: 1.4; height: 34px; }
  .totals td { background: #f1f5f9; font-weight: 800; height: 26px; }
  .totals .label { text-align: right; }
  .footer { display: flex; justify-content: space-between; align-items: flex-end; gap: 18px; margin-top: 12px; padding: 0 2px; }
  .legend { font-size: 9px; color: #334155; }
  .sign { min-width: 200px; text-align: center; font-size: 9.5px; }
  .sign .line { border-top: 1px solid #334155; margin-bottom: 4px; height: 22px; }
</style>
</head>
<body>
<div id="batch-sheet">
  <div class="header">
    <div class="header-top">
      <div class="institute">RCLD ISLAMPUR<small>Batch Attendance &amp; Fee Register</small></div>
      <div class="batch-title">${esc(batch.code || "Batch")}<span>${esc(batch.name)}</span></div>
    </div>
    <div class="meta">
      <div><b>Batch Code</b><span>${esc(batch.code || "—")}</span></div>
      <div><b>Batch Name</b><span>${esc(batch.name || "—")}</span></div>
      <div><b>Course</b><span>${esc(courseDisplay)}</span></div>
      <div><b>Series &amp; Timing</b><span>${esc(series)} · ${esc(batch.timingSummary || "—")}</span></div>
      <div><b>Assigned Faculty</b><span>${esc(batch.facultyDisplay || "Unassigned")}</span></div>
      <div><b>Total Students</b><span>${students.length} / ${batch.capacity > 0 ? batch.capacity : "No limit"}</span></div>
      <div><b>Room</b><span>${esc(batch.room || "—")}</span></div>
      <div><b>Date</b><span>${BLANK_DATE}</span></div>
    </div>
  </div>

  <table>
    <colgroup>
      <col style="width:24px" />
      <col style="width:74px" />
      <col style="width:132px" />
      <col style="width:68px" />
      <col style="width:46px" /><col style="width:46px" /><col style="width:46px" /><col style="width:46px" /><col style="width:46px" />
      <col style="width:58px" />
      <col style="width:52px" />
      <col style="width:52px" />
      <col style="width:58px" />
      <col style="width:56px" />
      <col style="width:74px" />
    </colgroup>
    <thead>
      <tr>
        <th class="center">#</th>
        <th>Student Code / Reg No.</th>
        <th>Student Name</th>
        <th class="center">Mobile No.</th>
        ${[0, 1, 2, 3, 4].map(() => `<th class="date-col">Date: ______<br/>(P / A / L)</th>`).join("")}
        <th class="num">Total Fees</th>
        <th class="num">Monthly Due</th>
        <th class="num">Previous Due</th>
        <th class="num">Due Till Now</th>
        <th class="num">Total Due</th>
        <th>Remarks</th>
      </tr>
    </thead>
    <tbody>
      ${studentRows}
      <tr class="totals">
        <td colspan="4" class="label">Totals (${students.length} students)</td>
        ${[0, 1, 2, 3, 4].map(() => `<td class="attendance-cell"></td>`).join("")}
        <td class="num">${inr(totals.totalFees)}</td>
        <td class="num">${inr(totals.monthlyFeesDue)}</td>
        <td class="num">${inr(totals.previousDue)}</td>
        <td class="num ${totals.dueTillNow > 0 ? "due" : ""}">${inr(totals.dueTillNow)}</td>
        <td class="num ${totals.totalDueFees > 0 ? "due" : ""}">${inr(totals.totalDueFees)}</td>
        <td></td>
      </tr>
    </tbody>
  </table>

  <div class="footer">
    <div class="legend">Mark <b>P</b> = Present &nbsp;·&nbsp; <b>A</b> = Absent &nbsp;·&nbsp; <b>L</b> = Leave</div>
    <div class="sign"><div class="line"></div>Faculty Signature</div>
    <div class="sign"><div class="line"></div>Office / Centre Head</div>
    <div class="sign"><div class="line"></div>${BLANK_DATE}</div>
  </div>
</div>
<script>
(function () {
  var printed = false;
  function go() {
    if (printed) return;
    printed = true;
    try { window.focus(); } catch (e) {}
    window.print();
  }
  if (document.readyState === "complete") setTimeout(go, 150);
  else window.addEventListener("load", function () { setTimeout(go, 150); });
})();
</script>
</body>
</html>`;
}

export function printBatchSheet(input: PrintBatchSheetInput) {
  const html = buildBatchSheetHtml(input);
  const win = window.open("", "_blank", "width=1200,height=850");
  if (!win) {
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => iframe.remove(), 60000);
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
