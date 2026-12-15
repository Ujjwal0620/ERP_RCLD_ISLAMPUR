import * as XLSX from "xlsx";
import { parseSafeDate } from "@/lib/import/canonical";
import {
  buildHeaderIndex,
  detectPaymentHeaderRow,
  detectStudentHeaderRow,
  mapHeaderRows,
  type SheetRow,
} from "@/lib/import/payment-list-headers";
import { previewLegacyStudents, normalizeLegacyCode, financialYearForDate, paymentDeduplicationKey, courseFeeForLegacyLabel, type LegacyStudentRow } from "@/lib/import/student-import";

export const STUDENT_FIELDS=["St_Code","St_Name","D_O_B","Sex","St_Father","Address","Ph_no","Qualification","Form_no","D_O_A","Course"];
export const PAYMENT_FIELDS=["St_Code","St_Name_cr","St_Name","Course","Amt_Paid","MR_No","D_O_P"];

type WorkbookSheet = {
  name: string;
  headers: string[];
  sampleRows: Record<string, unknown>[];
  rows: Record<string, unknown>[];
  matrix: unknown[][];
  headerRow: number;
  studentHeaderRow: number;
  paymentHeaderRow: number;
};

const norm=(s:unknown)=>String(s??"").toLowerCase().replace(/[._-]+/g," ").replace(/\s+/g," ").trim();

function sheetMatrix(worksheet: XLSX.WorkSheet): unknown[][] {
  // blankrows:true keeps matrix indices aligned with real Excel rows, so
  // conflict reports can point at the correct row even when blanks intervene.
  return XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, defval: "", raw: true, blankrows: true });
}

function readSheets(buffer: Buffer): { workbook: XLSX.WorkBook; sheets: WorkbookSheet[] } {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const sheets = workbook.SheetNames.map((name) => {
    const worksheet = workbook.Sheets[name];
    const matrix = sheetMatrix(worksheet);
    const studentHeaderRow = detectStudentHeaderRow(matrix);
    const paymentHeaderRow = detectPaymentHeaderRow(matrix);
    const headerRow = paymentHeaderRow >= 0 ? paymentHeaderRow : studentHeaderRow >= 0 ? studentHeaderRow : 0;
    return {
      name,
      headers: (matrix[headerRow] ?? []).map((cell) => String(cell ?? "")),
      sampleRows: XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: "", raw: true }).slice(0, 3),
      rows: XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: "", raw: true }),
      matrix,
      headerRow,
      studentHeaderRow,
      paymentHeaderRow,
    };
  });
  return { workbook, sheets };
}

/**
 * Workbook analysis used by the older preview/commit routes. The table may
 * start on any of the first 10 rows, and every payment sheet is detected (not
 * only the first one) so multi-day payment lists are fully understood.
 */
export function workbookSheets(buffer:Buffer,fileName:string){
 const { sheets } = readSheets(buffer);
 const student=sheets.find(s=>s.studentHeaderRow>=0)??sheets[0];
 const paymentSheets=sheets.filter(s=>s.paymentHeaderRow>=0);
 const payment=paymentSheets[0];
 const mapping=(headers:string[],fields:string[])=>Object.fromEntries(fields.map(field=>[field,headers.find(h=>HEADER_ALIASES_FOR_MAPPING[field]?.some(a=>norm(a)===norm(h)))??""]));
 return {
   fileName,
   sheets:sheets.map(s=>({name:s.name,headers:s.headers,sampleRows:s.sampleRows})),
   studentSheet:student?.name??"",
   paymentSheet:payment?.name??"",
   paymentSheets:paymentSheets.map(s=>s.name),
   studentMapping:mapping(student?.headers??[],STUDENT_FIELDS),
   paymentMapping:mapping(payment?.headers??[],PAYMENT_FIELDS),
   _rows:sheets,
 };
}

/** Aliases used by the legacy preview mapping (kept separate for clarity). */
const HEADER_ALIASES_FOR_MAPPING: Record<string,string[]> = {
 St_Code:["st code","stcode","student code","registration no","registration number","regn no","reg no","code"],
 St_Name:["st name","stname","student name","name","applicant name","full name"],
 D_O_B:["d o b","dob","date of birth","birth date"],
 Sex:["sex","gender"],
 St_Father:["st father","father name","father","guardian name"],
 Address:["address","present address","full address"],
 Ph_no:["ph no","phno","phone","phone no","mobile","mobile no","contact no"],
 Qualification:["qualification","education"],
 Form_no:["form no","formno","form number"],
 D_O_A:["d o a","doa","date of admission","admission date"],
 Course:["course","course name","program"],
 St_Name_cr:["st name cr","student name cr","name cr"],
 Amt_Paid:["amt paid","amount paid","paid amount"],
 MR_No:["mr no","mrno","receipt no","receipt number","mr number"],
 D_O_P:["d o p","dop","date of payment","payment date","paid date"],
};

export function mapRows(rows:Record<string,unknown>[],mapping:Record<string,string>,fields:string[]){
 return rows.map(row=>Object.fromEntries(fields.map(field=>[field,row[mapping[field]]??""])));
}
export function buildStudentPreview(rows:Record<string,unknown>[]){
 return previewLegacyStudents(rows as LegacyStudentRow[]);
}
export function buildPaymentPreview(rows:Record<string,unknown>[]){
 return rows.map((row,index)=>{const code=normalizeLegacyCode(row.St_Code,row.St_Name);const amount=Number(String(row.Amt_Paid??"").replace(/,/g,""));const key=paymentDeduplicationKey({studentCode:code,receiptNo:row.MR_No,paymentDate:row.D_O_P,amount});const date=toDate(row.D_O_P);const fee=courseFeeForLegacyLabel(row.Course);return {sourceRow:index+2,raw:row,registrationCode:code,studentName:String(row.St_Name_cr||row.St_Name||"").trim().replace(/_\d+\s*$/,"").replace(/\s+/g," "),courseLabel:String(row.Course??"").trim(),amountPaid:Number.isFinite(amount)?Math.round(amount*100):0,mrNo:String(row.MR_No??"").trim().replace(/\.0$/,""),paymentDate:date,financialYear:financialYearForDate(row.D_O_P),normalizedPaymentKey:key,courseCode:fee.courseCode,issues:[...(code?[]:[{row:index+2,field:"St_Code",code:"MISSING_CODE",message:"Payment has no student code.",severity:"ERROR"}]),...(amount>0?[]:[{row:index+2,field:"Amt_Paid",code:"INVALID_AMOUNT",message:"Payment amount must be greater than zero.",severity:"ERROR"}]),...(!date?[{row:index+2,field:"D_O_P",code:"INVALID_PAYMENT_DATE",message:"Payment date is missing or invalid.",severity:"ERROR"}]:[])]};});
}
function toDate(value:unknown):Date|null{
 return parseSafeDate(value).date;
}

/**
 * Reads every payment sheet in a workbook and returns canonical raw rows.
 * Used by the payment-list import test and available to any server-side caller
 * that needs the same parsing rules as the browser worker.
 */
export function readPaymentListSheets(buffer: Buffer): Array<{ name: string; rows: SheetRow[] }> {
  const { sheets } = readSheets(buffer);
  const out: Array<{ name: string; rows: SheetRow[] }> = [];
  for (const sheet of sheets) {
    if (sheet.paymentHeaderRow < 0) continue;
    out.push({ name: sheet.name, rows: mapHeaderRows(sheet.matrix, sheet.paymentHeaderRow, sheet.name) });
  }
  return out;
}

export function readPaymentListRows(buffer: Buffer): SheetRow[] {
  return readPaymentListSheets(buffer).flatMap((sheet) => sheet.rows);
}

/** Headers mapped for one sheet, useful for diagnostics/tests. */
export function paymentListHeaderIndex(headers: unknown[]): Record<string, number> {
  return buildHeaderIndex(headers);
}
