# Historical Excel import specification

**Source workbook:** `Admission List 01.04.2025 TO 17.11.2026.xlsx`  
**Inspection date:** 28 November 2026  
**Purpose:** Define a safe migration from the supplied student master and payment history workbook.

## 1. Workbook structure observed

The workbook contains two worksheets:

| Worksheet | Observed rows | Observed columns | Meaning |
|---|---:|---|---|
| `Student Data` | 3,226 | `St_Code`, `St_Name`, `D_O_B`, `Sex`, `St_Father`, `Address`, `Ph_no`, `Qualification`, `Form_no`, `D_O_A`, `Course` | Student/admission master |
| `1.4.25 to 17.11.26` | 15,366 | `St_Code`, `St_Name_cr`, `St_Name`, `Course`, `Amt_Paid`, `MR_No`, `D_O_P` | One row per historical payment |

The payment worksheet is transaction-oriented, not a Jan–Dec monthly-column layout. Each row should be interpreted as a separate historical payment candidate.

## 2. Data quality observations

The workbook inspection found:

- Student Data: 3,226 rows and 3,222 distinct non-empty `St_Code` values; 4 rows repeat a code.
- Payment sheet: 15,366 rows and 3,873 distinct non-empty `St_Code` values.
- 2,655 student codes have more than one payment row.
- 788 distinct payment-sheet codes do not appear in Student Data.
- 137 distinct Student Data codes have no payment row in this workbook.
- The `Course` column is blank for all 15,366 payment rows.
- `MR_No` repeats and must not be treated as a globally unique receipt key (5,345 repeated values were observed).

These are migration facts, not errors to silently repair. Keep all source rows and surface the discrepancies to the operator.

## 3. Proposed field mapping: Student Data

| Source column | Target concept | Mapping rule |
|---|---|---|
| `St_Code` | Identifier: legacy student/registration code | Preserve exact raw value; normalize a separate lookup value; do not assume it is the only code for the person |
| `St_Name` | Student full name | Remove a trailing `_<St_Code>` suffix only when it exactly matches the row code; retain raw source value |
| `D_O_B` | Date of birth | Parse Excel date serial/date cell; preserve unresolved raw value if invalid |
| `Sex` | Gender | Map known source values such as M/F; unknown values require review |
| `St_Father` | Father/guardian name | Preserve source text |
| `Address` | Address raw text | Parse recognizable VILL/PO/PS/DIST/PIN fragments as suggestions; retain full original text |
| `Ph_no` | Contact numbers | Split comma-separated values into candidate student and guardian contacts; do not assume both numbers are valid |
| `Qualification` | Qualification/source qualification | Preserve as source text; map to structured education rows only when clear |
| `Form_no` | Form identifier | Preserve as a separate identifier |
| `D_O_A` | Admission date | Parse as date |
| `Course` | Course alias/source course label | Match against configured course codes/aliases; unresolved values require mapping |

## 4. Proposed field mapping: payment sheet

| Source column | Target concept | Mapping rule |
|---|---|---|
| `St_Code` | Student identifier link | Link to a matching Student identifier if unique; otherwise place in an unmatched/ambiguous queue |
| `St_Name_cr` | Source name snapshot | Preserve as transaction-side historical name evidence |
| `St_Name` | Source name snapshot | Preserve exactly; do not use as sole identity key |
| `Course` | Source course label | Currently blank in the observed workbook; leave unknown |
| `Amt_Paid` | Historical payment amount | Parse as INR and convert to integer paise; invalid/negative values require review |
| `MR_No` | Legacy receipt reference | Preserve as text; not unique; never use alone as idempotency key |
| `D_O_P` | Payment date | Parse as date; display in Asia/Kolkata |

Every imported payment must retain `importBatchId`, worksheet name, source row number, raw source values, normalized source fingerprint and import status. Do not fabricate a course, installment month, payment mode, collector or receipt date if the workbook does not provide it.

## 5. Identity resolution and multiple registration codes

A student may have several identifiers and several enrollments. The importer must:

1. Match exact normalized source code first.
2. If no exact code exists, suggest candidate people using normalized name plus DOB plus parent name and/or phone.
3. Display evidence and confidence for each candidate.
4. Require a human decision to link a new identifier/enrollment to an existing Student.
5. Create a new Student only when no safe match is confirmed.
6. Never auto-merge people based only on a similar name or shared phone.
7. Keep every distinct course/semester registration as its own Enrollment and identifier.
8. Attach a payment to the correct Enrollment only when the source evidence identifies it. Otherwise preserve it as an unresolved legacy payment for manual allocation.

The supplied workbook alone does not prove that two different `St_Code` values belong to the same person. Any cross-code merge requires operator confirmation or another authoritative source.

## 6. Import UI requirements

The Universal Excel Import wizard must include:

- Workbook/sheet selector and header-row detection.
- Column mapping grid with source sample values and target field selector.
- AI mapping suggestions with confidence and rationale; suggestions are never silently accepted.
- Data normalization preview.
- Duplicate code and possible duplicate-person review.
- Unmatched payment queue.
- Invalid date/amount/code and blank-required-field issue lists.
- Preview of new Students, linked identifiers, Enrollments and ledger entries.
- Dry-run mode and explicit commit confirmation.
- Idempotent re-import behavior.
- Downloadable error report and post-import reconciliation report.
- Import batch history with counts and compensating rollback actions.

## 7. Financial migration safety

Historical payments are imported as legacy ledger entries with source provenance. They are not re-issued as new receipts. Do not make old `MR_No` values unique. If the application needs a new internal transaction ID, generate it independently and store the old number in `legacyReceiptNo`.

Because the payment sheet lacks course labels, installment labels and payment mode, do not assign those fields by guess. The import preview must show “Unallocated / Needs review” where the correct enrollment cannot be established.

## 8. Required reconciliation after import

Before accepting the import, compare:

- Source student row count vs imported source records.
- Distinct source codes vs linked identifiers.
- Duplicate student codes and their resolution status.
- Source payment row count vs imported ledger row count.
- Total source `Amt_Paid` vs total imported amount (in paise).
- Payment counts by date and by legacy code.
- Unmatched and ambiguous payment counts.
- Repeated `MR_No` values retained without collision.
- Student codes with no payment and payment codes with no master row.

The import must not be marked complete while unexplained row-count or amount differences remain.
