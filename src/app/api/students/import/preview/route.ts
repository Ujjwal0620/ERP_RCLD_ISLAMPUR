import {NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {requirePermission} from "@/lib/auth";
import {connectToDatabase} from "@/lib/db";
import {workbookSheets,mapRows,buildStudentPreview,buildPaymentPreview,STUDENT_FIELDS,PAYMENT_FIELDS} from "@/lib/import/workbook";
import StudentImportStaging from "@/models/StudentImportStaging";
import StudentMaster from "@/models/StudentMaster";
import StudentIdentifier from "@/models/StudentIdentifier";
import StudentEnrollment from "@/models/StudentEnrollment";
import StudentFeePayment from "@/models/StudentFeePayment";
export const runtime="nodejs";export const maxDuration=60;
const chunks=<T,>(a:T[],n:number)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,(i+1)*n));const identity=(name:string,father:string)=>name.trim().replace(/\s+/g," ").toUpperCase()+"|"+father.trim().replace(/\s+/g," ").toUpperCase();
export async function POST(request:Request){
 try{const actor=await requirePermission("students.create");const form=await request.formData();const file=form.get("file");if(!(file instanceof File))return NextResponse.json({error:"Upload the workbook again to generate a staged preview."},{status:400});
 const analyzed=workbookSheets(Buffer.from(await file.arrayBuffer()),file.name);const studentSheet=String(form.get("studentSheet")||analyzed.studentSheet);const paymentSheet=String(form.get("paymentSheet")||analyzed.paymentSheet);const studentMapping=JSON.parse(String(form.get("studentMapping")||JSON.stringify(analyzed.studentMapping))) as Record<string,string>;const paymentMapping=JSON.parse(String(form.get("paymentMapping")||JSON.stringify(analyzed.paymentMapping))) as Record<string,string>;
 const source=analyzed._rows;const s=source.find(x=>x.name===studentSheet);if(!s)return NextResponse.json({error:"Selected student sheet does not exist."},{status:400});
 const students=buildStudentPreview(mapRows(s.rows,studentMapping,STUDENT_FIELDS));const p=source.find(x=>x.name===paymentSheet);const payments=p?buildPaymentPreview(mapRows(p.rows,paymentMapping,PAYMENT_FIELDS)):[];
 await connectToDatabase();
 const codes=students.map(x=>x.registrationCode).filter(Boolean);const existingCodes=await StudentIdentifier.find({normalizedCode:{$in:codes}}).select("normalizedCode").lean();const known=new Set(existingCodes.map(x=>x.normalizedCode));
 const paymentCodes=new Set(payments.map(x=>x.registrationCode));const studentCodes=new Set(students.map(x=>x.registrationCode));const legacyCodes=[...paymentCodes].filter(x=>x&&!studentCodes.has(x)&&!known.has(x));
   const identities=new Set(students.map(x=>identity(x.fullName,x.fatherName)));const existingMasters=await StudentMaster.find({identityKey:{$in:[...identities]}}).select("identityKey").lean();const existingIdentity=new Set(existingMasters.map(x=>x.identityKey));const codesByIdentity=new Map<string,Set<string>>();for(const row of students){const k=identity(row.fullName,row.fatherName);if(!codesByIdentity.has(k))codesByIdentity.set(k,new Set());if(row.registrationCode)codesByIdentity.get(k)!.add(row.registrationCode);}const enrollmentKeys=[...new Set(students.map(x=>x.registrationCode+"|"+x.courseLabel))];const existingEnrollments=await StudentEnrollment.find({stCode:{$in:codes},course:{$in:[...new Set(students.map(x=>x.courseLabel))]}}).select("stCode course").lean();const existingEnrollmentKeys=new Set(existingEnrollments.map(x=>x.stCode+"|"+x.course));
 const warnings=[...students.flatMap(x=>x.issues),...payments.flatMap(x=>x.issues)];
 const paymentKeys=new Set<string>();let duplicatePaymentsSkipped=0;for(const x of payments){if(paymentKeys.has(x.normalizedPaymentKey))duplicatePaymentsSkipped++;else paymentKeys.add(x.normalizedPaymentKey);}
 const existingPaymentKeys=await StudentFeePayment.find({normalizedPaymentKey:{$in:[...paymentKeys]}}).select("normalizedPaymentKey").lean();duplicatePaymentsSkipped+=existingPaymentKeys.length;const knownIdentities=new Set(students.filter(x=>known.has(x.registrationCode)).map(x=>identity(x.fullName,x.fatherName)));const counts={newStudents:[...identities].filter(k=>!existingIdentity.has(k)&&!knownIdentities.has(k)).length,returningMultiSemesterMerges:[...codesByIdentity.values()].filter(set=>set.size>1).length,enrollmentsToCreate:enrollmentKeys.filter(k=>!existingEnrollmentKeys.has(k)).length,matchedPayments:payments.filter(x=>studentCodes.has(x.registrationCode)||known.has(x.registrationCode)).length,legacyStudentsFromPayments:legacyCodes.length,duplicatePaymentsSkipped};
  const batchId=randomUUID();const ops:unknown[]=[];const stage=(kind:"STUDENTS"|"PAYMENTS",rows:unknown[])=>{for(const [i,chunk] of chunks(rows,300).entries())ops.push({insertOne:{document:{batchId,kind,chunkNo:i+1,fileName:file.name,[kind==="STUDENTS"?"studentRows":"paymentRows"]:chunk,createdBy:actor.id,status:"PREVIEWED"}}});};
  stage("STUDENTS",students);stage("PAYMENTS",payments);ops.push({insertOne:{document:{batchId,kind:"META",chunkNo:0,fileName:file.name,counts,warnings,createdBy:actor.id,status:"PREVIEWED"}}});
  await StudentImportStaging.bulkWrite(ops as Parameters<typeof StudentImportStaging.bulkWrite>[0],{ordered:false});
 return NextResponse.json({success:true,batchId,counts,warnings,previewStudents:students.slice(0,50),previewPayments:payments.slice(0,50),totalStudentRows:students.length,totalPaymentRows:payments.length});
 }catch(error){const m=error instanceof Error?error.message:"";if(m==="UNAUTHENTICATED")return NextResponse.json({error:"Authentication required."},{status:401});if(m==="FORBIDDEN")return NextResponse.json({error:"Import permission required."},{status:403});console.error("[import/preview]",error);return NextResponse.json({error:"Unable to stage workbook preview."},{status:500});}
}
