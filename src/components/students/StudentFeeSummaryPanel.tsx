import { formatDate, formatINR } from "@/lib/format";

type InstallmentRow = {
  index: number;
  label: string;
  amount: number;
  paid: number;
  balance: number;
  status: string;
  dueDate: string | null;
};

export type StudentFeeSummaryView = {
  courseFeeTotal: number;
  coursePaid: number;
  courseDue: number;
  instituteExtraCollected: number;
  totalCollected: number;
  receipts: number;
  feeStatus: string;
  discount: number;
  extras: Array<{ label: string; amount: number }>;
  installments: InstallmentRow[];
};

const statusTone = (status: string) =>
  /paid/i.test(status) && !/not|un/i.test(status) ? "ok" : /partial/i.test(status) ? "warn" : "bad";

export default function StudentFeeSummaryPanel({
  summary,
  plan,
}: {
  summary: StudentFeeSummaryView;
  plan: { admissionFee: number; registrationFee: number; idCardFee: number; discount: number; installmentCount: number; installmentAmount: number } | null;
}) {
  const progress = summary.courseFeeTotal > 0
    ? Math.min(100, Math.round((summary.coursePaid / summary.courseFeeTotal) * 100))
    : 0;

  return <section className="fee-summary-panel">
    <div className="erp-card">
      <div className="erp-card-head">
        <div><h2>Fee Summary</h2><p>Two-bucket ledger: course fee and institute extras are tracked separately.</p></div>
        <span className={`status-pill ${statusTone(summary.feeStatus)}`}>{summary.feeStatus}</span>
      </div>
      <div className="fee-summary-grid">
        <div><span>Course fee total</span><strong className="tabular-nums">{formatINR(summary.courseFeeTotal)}</strong></div>
        <div><span>Course fee paid</span><strong className="tabular-nums">{formatINR(summary.coursePaid)}</strong></div>
        <div><span>Course fee due</span><strong className="tabular-nums">{formatINR(summary.courseDue)}</strong></div>
        <div><span>Institute extras</span><strong className="tabular-nums">{formatINR(summary.instituteExtraCollected)}</strong></div>
        <div><span>Total collected</span><strong className="tabular-nums">{formatINR(summary.totalCollected)}</strong></div>
        <div><span>Receipts</span><strong className="tabular-nums">{summary.receipts}</strong></div>
      </div>
      <div className="fee-progress"><div style={{ width: `${progress}%` }} /><span>{progress}% of course fee collected</span></div>
      <div className="fee-summary-meta">
        <span>Plan: Admission {formatINR(plan?.admissionFee ?? 0)} · Registration {formatINR(plan?.registrationFee ?? 0)} · ID Card {formatINR(plan?.idCardFee ?? 0)}</span>
        {summary.discount > 0 && <span className="status-pill ok">Discount {formatINR(summary.discount)}</span>}
        {summary.extras.length > 0 && <span className="status-pill warn">Extras: {summary.extras.map((item) => `${item.label} ${formatINR(item.amount)}`).join(" · ")}</span>}
      </div>
      {summary.installments.length > 0 && <div className="student-table-wrap"><table className="student-table"><thead><tr><th>#</th><th>Installment</th><th>Due date</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead><tbody>
        {summary.installments.map((item) => <tr key={item.index}>
          <td className="tabular-nums">{item.index}</td>
          <td>{item.label}</td>
          <td className="tabular-nums">{item.dueDate ? formatDate(item.dueDate) : "—"}</td>
          <td className="tabular-nums">{formatINR(item.amount)}</td>
          <td className="tabular-nums">{formatINR(item.paid)}</td>
          <td className="tabular-nums">{formatINR(item.balance)}</td>
          <td><span className={`status-pill ${statusTone(item.status)}`}>{item.status}</span></td>
        </tr>)}
      </tbody></table></div>}
    </div>
  </section>;
}
