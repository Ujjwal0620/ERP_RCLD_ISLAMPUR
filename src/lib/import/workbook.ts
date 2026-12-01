import * as XLSX from "xlsx";
import { previewLegacyStudents, normalizeLegacyCode, financialYearForDate, paymentDeduplicationKey, courseFeeForLegacyLabel, type LegacyStudentRow } from "@/lib/import/student-import";

export const STUDENT_FIELDS=["St_Code","St_Name","D_O_B","Sex","St_Father","Address","Ph_no","Qualification","Form_no","D_O_A","Course"];
export const PAYMENT_FIELDS=["St_Code","St_Name_cr","St_Name","Course","Amt_Paid","MR_No","D_O_P"];
const aliases:Record<string,string[]> = {
 St_Code:["st_code","student code","student_code","regn no","registration no","registration number","reg no","regn_no","code"],
 St_Name:["st_name","student name","name","applicant name"], D_O_B:["d_o_b","dob","date of birth","birth date"],
 Sex:["sex","gender"], St_Father:["st_father","father name","guardian name","father/guardian"],
 Address:["address","present address"], Ph_no:["ph_no","ph no","phone","mobile","mobile number","contact number"],
 Qualification:["qualification","education"], Form_no:["form_no","form no","form number"], D_O_A:["d_o_a","admission date","date of admission"],
 Course:["course","course name","program"], St_Name_cr:["st_name_cr","student name cr","name cr"],
 Amt_Paid:["amt_paid","amount paid","amount","paid amount"], MR_No:["mr_no","mr no","receipt no","receipt number","mr number"],
 D_O_P:["d_o_p","payment date","date of payment","paid date"]
};
const norm=(s:unknown)=>String(s??"").toLowerCase().replace(/[._-]+/g," ").replace(/\s+/g," ").trim();
export function workbookSheets(buffer:Buffer,fileName:string){
 const wb=XLSX.read(buffer,{type:"buffer",cellDates:true});
 const sheets=wb.SheetNames.map(name=>{const rows=XLSX.utils.sheet_to_json<Record<string,unknown>>(wb.Sheets[name],{defval:"",raw:true});const headers=rows.length?Object.keys(rows[0]):[];return {name,headers,sampleRows:rows.slice(0,3),rows};});
 const has=(headers:string[],field:string)=>headers.some(h=>aliases[field]?.some(a=>norm(a)===norm(h)));
 const student=sheets.find(s=>has(s.headers,"St_Code")&&has(s.headers,"St_Name"))??sheets[0];
 const payment=sheets.find(s=>s!==student&&has(s.headers,"Amt_Paid")&&has(s.headers,"MR_No"));
 const mapping=(headers:string[],fields:string[])=>Object.fromEntries(fields.map(field=>[field,headers.find(h=>aliases[field]?.some(a=>norm(a)===norm(h)))??""]));
 return {fileName,sheets:sheets.map(s=>({name:s.name,headers:s.headers,sampleRows:s.sampleRows})),studentSheet:student?.name??"",paymentSheet:payment?.name??"",studentMapping:mapping(student?.headers??[],STUDENT_FIELDS),paymentMapping:mapping(payment?.headers??[],PAYMENT_FIELDS),_rows:sheets};
}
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
 if(value instanceof Date&&!Number.isNaN(value.getTime()))return value;
 if(typeof value==="number"&&value>0)return new Date(Date.UTC(1899,11,30)+Math.floor(value)*86400000);
 const s=String(value??"").trim();if(!s)return null;
 const m=s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
 if(m){const y=Number(m[3].length===2?"20"+m[3]:m[3]);const d=new Date(Date.UTC(y,Number(m[2])-1,Number(m[1])));return Number.isNaN(d.getTime())?null:d;}
 const d=new Date(s);return Number.isNaN(d.getTime())?null:d;
}
