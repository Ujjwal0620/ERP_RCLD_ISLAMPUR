import RCLDLogo from "@/components/RCLDLogo";
import { formatReceiptDate, formatINRReceipt, formatINRAlways, type StudentFeeReceiptData, type ReceiptCopyMode } from "@/lib/fees/receipt-data";

function MoneySlot({ value }: { value: number }) {
  const text = formatINRReceipt(value);
  return <span className="sfr-money">{text || "\u00A0"}</span>;
}

function UnderlineValue({ value, className = "" }: { value: string; className?: string }) {
  return <span className={`sfr-uline ${className}`.trim()}>{value || "\u00A0"}</span>;
}

function ReceiptOne({ data, copyLabel }: { data: StudentFeeReceiptData; copyLabel?: string }) {
  const mode = data.paymentMode || "CASH";
  const txn = mode === "CASH" ? "" : data.transactionId;
  const hasLegacy = (data.legacyOther ?? 0) > 0;

  return (
    <article className="sfr-sheet" id={copyLabel ? undefined : "rcld-fee-receipt-print"}>
      <div className="sfr-outer">
        {/* Row 1: Header */}
        <div className="sfr-head">
          <div className="sfr-head-left">
            <div className="sfr-logo-wrap">
              <RCLDLogo style={{ width: 66, height: 66 }} />
            </div>
            <div className="sfr-title-block">
              <div className="sfr-title">RASHTRIYA COMPUTER LITERACY DRIVE</div>
              <div className="sfr-subtitle">STUDENT FEE RECEIPT</div>
            </div>
          </div>
          <div className="sfr-head-right">
            <div className="sfr-head-field">
              <div className="sfr-head-label">Payment Date</div>
              <div className="sfr-head-value">{formatReceiptDate(data.paymentDate) || "\u00A0"}</div>
            </div>
            <div className="sfr-head-field">
              <div className="sfr-head-label">Receipt No:</div>
              <div className="sfr-head-value sfr-receipt-no">{data.receiptNo || "\u00A0"}</div>
            </div>
          </div>
        </div>

        {/* Row 2: Cyan institute bar */}
        <div className="sfr-cyan-bar">
          <span>RCLD-ISLAMPUR</span>
          <span>AEC Code:- RCLD/ISL-001</span>
          <span>Deshbandhu Para Islampur</span>
        </div>

        {/* Row 3: Student details + Course fee breakup */}
        <div className="sfr-row3">
          <div className="sfr-student-box">
            <div className="sfr-navy-bar">STUDENT DETAILS</div>
            <div className="sfr-student-body">
              <div className="sfr-field-row">
                <div className="sfr-field sfr-field-grow">
                  <span className="sfr-label">Student Name</span>
                  <UnderlineValue value={data.studentName} className="sfr-upper" />
                </div>
                <div className="sfr-field sfr-field-reg">
                  <span className="sfr-label">Registration No (AEC)</span>
                  <UnderlineValue value={data.stCode} />
                </div>
              </div>
              <div className="sfr-field-row">
                <div className="sfr-field sfr-field-grow">
                  <span className="sfr-label">Course Name</span>
                  <UnderlineValue value={data.courseName} />
                </div>
                <div className="sfr-field sfr-field-dur">
                  <span className="sfr-label">Course Duration</span>
                  <UnderlineValue value={data.courseDuration} />
                </div>
              </div>
            </div>
          </div>

          <div className="sfr-breakup-box">
            <div className="sfr-navy-bar">COURSE FEE BREAKUP</div>
            <div className="sfr-breakup-body">
              <div className="sfr-breakup-row">
                <span className="sfr-label">Course Fee</span>
                <span className="sfr-uline sfr-amt">{formatINRReceipt(data.courseFee) || "\u00A0"}</span>
              </div>
              <div className="sfr-breakup-row">
                <span className="sfr-label">Fees Paid Till Date</span>
                <span className="sfr-uline sfr-amt">{formatINRReceipt(data.feesPaidTillDate) || "\u00A0"}</span>
              </div>
              <div className="sfr-breakup-row">
                <span className="sfr-label">Amount Due</span>
                <span className="sfr-uline sfr-amt">{formatINRReceipt(data.amountDue) || "\u00A0"}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Row 4: Navy banner */}
        <div className="sfr-navy-banner">PAYMENT RECEIVED &ndash; COMPLETE TRANSACTION DETAILS</div>

        {/* Row 5: Bottom split */}
        <div className="sfr-row5">
          <div className="sfr-left-col">
            <div className="sfr-mode-block">
              <div className="sfr-mode-cell sfr-mode-left">
                <div className="sfr-mode-label">Mode Of Payment</div>
                <div className="sfr-mode-value">{mode}</div>
              </div>
              <div className="sfr-mode-cell sfr-mode-right">
                <div className="sfr-mode-label">Transaction ID</div>
                <div className="sfr-mode-value">{txn || "\u00A0"}</div>
              </div>
            </div>

            <div className="sfr-signatory">
              <div className="sfr-signatory-title">For RCLD-ISLAMPUR</div>
              <div className="sfr-signatory-space" />
              <div className="sfr-signatory-line" />
              <div className="sfr-signatory-text">
                <div>Authorized Signatory with office seal</div>
                <div>AEC:-Cyber World, Deshbandhupara, Islampur, Uttar Dinajpur</div>
                <div>AEC Code- ISL/001</div>
              </div>
            </div>

            <div className="sfr-terms">
              <div className="sfr-terms-title">TERMS &amp; CONDITIONS</div>
              <div className="sfr-term">1) The receipt is valid only after being authorized by AEC representative.</div>
              <div className="sfr-term">2) Fee once paid will never be refundable under any circumstances.</div>
              <div className="sfr-term">3) Any fee payment or installment made after 10th of the month, a late fine of Rs. 50 will be charged per month.</div>
            </div>
          </div>

          <div className="sfr-right-col">
            <div className="sfr-fee-header">
              <div className="sfr-fee-header-left">Fee Section / Purpose</div>
              <div className="sfr-fee-header-right">
                <div className="sfr-inst-label">Installment Month</div>
                <div className="sfr-inst-value">{data.installmentMonth || "\u00A0"}</div>
              </div>
            </div>

            <div className="sfr-fee-table">
              <div className="sfr-fee-row">
                <div className="sfr-fee-name">Admission Fee</div>
                <div className="sfr-fee-amt"><MoneySlot value={data.admissionFee} /></div>
              </div>
              <div className="sfr-fee-row">
                <div className="sfr-fee-name">Installment</div>
                <div className="sfr-fee-amt"><MoneySlot value={data.installmentFee} /></div>
              </div>
              <div className="sfr-fee-row sfr-fee-row-others">
                <div className="sfr-fee-name sfr-fee-name-others">Others</div>
                <div className="sfr-fee-others-grid">
                  <div className="sfr-other-pair"><span className="sfr-other-label">Lab Charge</span><span className="sfr-other-val">{formatINRReceipt(data.labCharge) || "\u00A0"}</span></div>
                  <div className="sfr-other-pair"><span className="sfr-other-label">Late Fine</span><span className="sfr-other-val">{formatINRReceipt(data.lateFine) || "\u00A0"}</span></div>
                  <div className="sfr-other-pair"><span className="sfr-other-label">Registration Fee</span><span className="sfr-other-val">{formatINRReceipt(data.registrationFee) || "\u00A0"}</span></div>
                  <div className="sfr-other-pair"><span className="sfr-other-label">ID Card</span><span className="sfr-other-val">{formatINRReceipt(data.idCard) || "\u00A0"}</span></div>
                  <div className="sfr-other-pair"><span className="sfr-other-label">Exam Fee</span><span className="sfr-other-val">{formatINRReceipt(data.examFee) || "\u00A0"}</span></div>
                  <div className="sfr-other-pair"><span className="sfr-other-label">Kits</span><span className="sfr-other-val">{formatINRReceipt(data.kits) || "\u00A0"}</span></div>
                  <div className="sfr-other-pair sfr-other-pair-wide"><span className="sfr-other-label">Certificate Correction</span><span className="sfr-other-val">{formatINRReceipt(data.certificateCorrection) || "\u00A0"}</span></div>
                  {hasLegacy && (
                    <div className="sfr-other-pair sfr-other-pair-wide"><span className="sfr-other-label">{data.legacyOtherLabel ? data.legacyOtherLabel.split(", ")[0] : "Other (Legacy)"}</span><span className="sfr-other-val">{formatINRReceipt(data.legacyOther)}</span></div>
                  )}
                </div>
              </div>
            </div>

            <div className="sfr-total-line">
              <span className="sfr-total-label">TOTAL</span>
              <span className="sfr-total-value">{formatINRAlways(data.totalAmount)}</span>
            </div>
          </div>
        </div>

        {copyLabel && <div className="sfr-copy-label">{copyLabel}</div>}
      </div>
    </article>
  );
}

export default function StudentFeeReceipt({
  data,
  mode = "single",
}: {
  data: StudentFeeReceiptData;
  mode?: ReceiptCopyMode;
}) {
  if (mode === "double") {
    return (
      <div className="sfr-double-wrap" id="rcld-fee-receipt-print">
        <ReceiptOne data={data} copyLabel="STUDENT COPY" />
        <div className="sfr-cut-line" aria-hidden="true"><span>✂ CUT HERE</span></div>
        <ReceiptOne data={data} copyLabel="OFFICE COPY" />
      </div>
    );
  }
  return <ReceiptOne data={data} />;
}
