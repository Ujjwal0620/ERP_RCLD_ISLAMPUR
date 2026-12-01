import {NextResponse} from "next/server";
import mongoose from "mongoose";
import {requirePermission} from "@/lib/auth";
import {connectToDatabase} from "@/lib/db";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import Enrollment from "@/models/Enrollment";
import StudentMaster from "@/models/StudentMaster";
import StudentEnrollment from "@/models/StudentEnrollment";
import StudentFeePayment from "@/models/StudentFeePayment";
import StudentImportStaging from "@/models/StudentImportStaging";
import ImportLog from "@/models/ImportLog";
import FeeLedgerEntry from "@/models/FeeLedgerEntry";
import {courseFeeForLegacyLabel,normalizeLegacyCode} from "@/lib/import/student-import";
import {buildStudentPreview,buildPaymentPreview} from "@/lib/import/workbook";
import {guardStudentImportUpdate} from "@/lib/import/import-field-guard";
export const runtime="nodejs";export const maxDuration=300;
const CHUNK=500;
const batches=<T,>(a:T[],n=CHUNK)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,(i+1)*n));
const identity=(name:string,father:string)=>((name||"").trim().replace(/\s+/g," ").toUpperCase()+"|"+(father||"").trim().replace(/\s+/g," ").toUpperCase());
const date=(v:unknown)=>{if(!v)return undefined;const d=new Date(String(v));return Number.isNaN(d.getTime())?undefined:d;};
const category=(course:string)=>/^(SM-|SC-|ROBOTICS)/i.test(course)?"CODING_FOR_KIDS":course.toUpperCase().startsWith("DOM")?"DIPLOMA":course.toUpperCase();
type MasterState={_id:mongoose.Types.ObjectId;fullName:string;fatherName:string;identityKey:string;primaryStCode:string;currentStCode:string;currentAdmissionDate?:Date;allRegistrationCodes:string[];previousCodes:string[];studentId?:mongoose.Types.ObjectId;enrollments:{stCode:string;course:string;enrollmentId:mongoose.Types.ObjectId;admissionDate?:Date}[]};
type StudentState=Record<string,unknown>&{_id:mongoose.Types.ObjectId;fullName:string;masterId?:mongoose.Types.ObjectId;normalizedStCode?:string;regnNo?:string;previousCodes?:string[];currentCourse?:string;admissionDate?:Date};
type EnrollmentState=Record<string,unknown>&{_id:mongoose.Types.ObjectId;studentId:mongoose.Types.ObjectId;stCode:string;course:string};
export async function POST(request:Request){
 let batchId="";
 try{
  const actor=await requirePermission("students.create");const body=await request.json() as {batchId?:string};if(!body.batchId)return NextResponse.json({error:"A staged batchId is required."},{status:400});batchId=body.batchId;
  await connectToDatabase();const stages=await StudentImportStaging.find({batchId,createdBy:actor.id}).sort({kind:1,chunkNo:1}).lean();const meta=stages.find(x=>x.kind==="META");if(!meta)return NextResponse.json({error:"Import staging batch was not found."},{status:404});if(meta.status==="COMMITTED")return NextResponse.json({success:true,alreadyCommitted:true,stats:meta.counts});
  const lock=await StudentImportStaging.findOneAndUpdate({batchId,kind:"META",status:"PREVIEWED",createdBy:actor.id},{$set:{status:"COMMITTING"}},{new:true});if(!lock)return NextResponse.json({error:"This import batch is already being committed or is no longer available."},{status:409});
  await StudentImportStaging.updateMany({batchId,createdBy:actor.id},{$set:{status:"COMMITTING"}});
  const students=(stages.flatMap(x=>x.kind==="STUDENTS"?x.studentRows:[]) as ReturnType<typeof buildStudentPreview>[number][]).sort((a,b)=>String(a.admissionDate||"").localeCompare(String(b.admissionDate||"")));const payments=stages.flatMap(x=>x.kind==="PAYMENTS"?x.paymentRows:[]) as ReturnType<typeof buildPaymentPreview>[number][];
  const stats={studentsCreated:0,studentsMatched:0,enrollmentsCreated:0,legacyStudentsCreated:0,paymentsCreated:0,duplicatePaymentsSkipped:0,errors:[] as string[]};
  const total=students.length+payments.length||1;let processed=0;
  const setProgress=async(phase:string)=>{await StudentImportStaging.updateOne({batchId,kind:"META",createdBy:actor.id},{$set:{progress:{phase,processed,total,percent:Math.min(99,Math.floor(processed*100/total))}}});};
  const safeBulk=async(label:string,task:()=>Promise<unknown>)=>{try{await task();}catch(e){stats.errors.push(label+": "+(e instanceof Error?e.message:"bulk write failed"));}};
  await setProgress("Preparing records");
  const studentByCode=new Map<string,{studentId:mongoose.Types.ObjectId;masterId:mongoose.Types.ObjectId}>();const touchedEnrollmentIds=new Set<string>();
  const studentCodes=[...new Set(students.map(x=>normalizeLegacyCode(x.registrationCode)).filter(Boolean))] as string[];const identityKeys=[...new Set(students.map(x=>identity(String(x.fullName||""),String(x.fatherName||""))).filter(Boolean))];
  const [identifierDocs,masterDocs,studentDocs,enrollmentDocs]=await Promise.all([
   StudentIdentifier.find({normalizedCode:{$in:studentCodes}}).select("studentId code normalizedCode isPrimary").lean(),
   StudentMaster.find({identityKey:{$in:identityKeys}}).lean(),
   Student.find({normalizedStCode:{$in:studentCodes}}).lean(),
   StudentEnrollment.find({stCode:{$in:studentCodes}}).lean()
  ]);
  const linkedIds=[...new Set(identifierDocs.map(x=>String(x.studentId)))];const linkedStudentDocs=linkedIds.length?await Student.find({_id:{$in:linkedIds}}).lean():[];
  const masterById=new Map<string,MasterState>();const masterByIdentity=new Map<string,MasterState>();const masterByCode=new Map<string,MasterState>();
  for(const d of masterDocs){const m=d as MasterState;masterById.set(String(m._id),m);masterByIdentity.set(m.identityKey,m);for(const code of m.allRegistrationCodes||[])if(code)masterByCode.set(code,m);if(m.currentStCode)masterByCode.set(m.currentStCode,m);}
  const studentById=new Map<string,StudentState>();for(const d of [...studentDocs,...linkedStudentDocs])studentById.set(String(d._id),d as StudentState);
  const identifierByCode=new Map(identifierDocs.map(d=>[d.normalizedCode,d]));const enrollmentByKey=new Map<string,EnrollmentState>();for(const d of enrollmentDocs)enrollmentByKey.set(d.stCode+"|"+d.course,d as EnrollmentState);
  for(const chunk of batches(students)){
   const newMasters=new Set<string>();const changedMasters=new Set<string>();const newStudents=new Set<string>();const changedStudents=new Set<string>();const identifierOps:unknown[]=[];const identifierCodes=new Set<string>();const enrollmentOps:unknown[]=[];const legacyOps:unknown[]=[];
   for(const row of chunk){
    try{
     const code=normalizeLegacyCode(row.registrationCode);const name=String(row.fullName||"").trim();const father=String(row.fatherName||"").trim();if(!code||!name)continue;
     const linked=identifierByCode.get(code);let student=linked?studentById.get(String(linked.studentId)):undefined;let master=student?.masterId?masterById.get(String(student.masterId)):undefined;if(linked&&student)stats.studentsMatched++;
     const key=identity(name,father);if(!master)master=masterByIdentity.get(key)||masterByCode.get(code);if(!student&&master?.studentId)student=studentById.get(String(master.studentId));
     if(!master){const id=new mongoose.Types.ObjectId();master={_id:id,fullName:name,fatherName:father,identityKey:key,primaryStCode:code,currentStCode:code,allRegistrationCodes:[code],previousCodes:[],enrollments:[]};masterById.set(String(id),master);masterByIdentity.set(key,master);masterByCode.set(code,master);newMasters.add(String(id));}
     if(!student){const id=new mongoose.Types.ObjectId();student={_id:id,fullName:name,fatherName:father||undefined,dateOfBirth:date(row.dateOfBirth),gender:row.gender==="M"?"M":row.gender==="F"?"F":"UNSPECIFIED",phoneNumbers:row.phoneNumbers||[],mobileNumber:row.mobileNumber||undefined,guardianContactNumber:row.guardianContactNumber||undefined,address:row.address||undefined,wardVillage:row.parsedAddress?.wardVillage||undefined,postOffice:row.parsedAddress?.postOffice||undefined,policeStation:row.parsedAddress?.policeStation||undefined,district:row.parsedAddress?.district||undefined,pinCode:row.parsedAddress?.pinCode||undefined,qualification:row.qualification||undefined,regnNo:code,normalizedStCode:code,studentNumber:code,studentCode:code,admissionDate:date(row.admissionDate),formNumber:row.formNumber||undefined,masterId:master._id,source:"IMPORT",sourceReferences:[body.batchId],legacyStatus:"CURRENT"};studentById.set(String(id),student);newStudents.add(String(id));master.studentId=id;changedMasters.add(String(master._id));stats.studentsCreated++;}
     if(!identifierByCode.has(code)&&!identifierCodes.has(code)){identifierOps.push({updateOne:{filter:{normalizedCode:code},update:{$setOnInsert:{studentId:student._id,code,normalizedCode:code,type:"LEGACY_STUDENT",source:"IMPORT",isPrimary:!master.primaryStCode}},upsert:true}});identifierCodes.add(code);}
     const course=String(row.courseLabel||"Previous Course (Legacy)").trim();const fee=courseFeeForLegacyLabel(course);const adm=date(row.admissionDate);const enKey=code+"|"+course;let enrollment=enrollmentByKey.get(enKey);
     if(!enrollment){const id=new mongoose.Types.ObjectId();enrollment={_id:id,studentId:student._id as mongoose.Types.ObjectId,masterId:master._id,stCode:code,course,courseCategory:category(course),semesterLabel:course,admissionDate:adm,feeConfig:{totalFeePaise:fee.totalFeePaise},summary:{totalFeePaise:fee.totalFeePaise??0,totalPaidPaise:0,dueAmountPaise:fee.totalFeePaise??0,feeStatus:fee.totalFeePaise===0?"Paid":"Not Paid"},source:"IMPORT"};enrollmentByKey.set(enKey,enrollment);enrollmentOps.push({insertOne:{document:enrollment}});stats.enrollmentsCreated++;}
     touchedEnrollmentIds.add(String(enrollment._id));
     legacyOps.push({updateOne:{filter:{studentId:student._id,registrationCode:code},update:{$setOnInsert:{studentId:student._id,courseNameSnapshot:course,registrationCode:code,admissionDate:adm,status:"ACTIVE",source:"IMPORT",sourceReference:body.batchId}},upsert:true}});
     const codes=[...new Set([...(master.allRegistrationCodes||[]),code])];const latestIsNew=!master.currentAdmissionDate||(!!adm&&adm.getTime()>new Date(master.currentAdmissionDate).getTime());const current=latestIsNew?code:(master.currentStCode||code);const previous=codes.filter(x=>x!==current);
     master.currentStCode=current;master.currentAdmissionDate=latestIsNew?adm:master.currentAdmissionDate;master.allRegistrationCodes=codes;master.previousCodes=previous;master.studentId=student._id as mongoose.Types.ObjectId;if(!master.enrollments.some(e=>String(e.enrollmentId)===String(enrollment._id)))master.enrollments.push({stCode:code,course,enrollmentId:enrollment._id as mongoose.Types.ObjectId,admissionDate:adm});changedMasters.add(String(master._id));
     student.masterId=master._id;student.normalizedStCode=current;student.regnNo=current;student.previousCodes=previous;student.currentCourse=latestIsNew?course:String(student.currentCourse||"");student.admissionDate=latestIsNew?adm:student.admissionDate;changedStudents.add(String(student._id));
     studentByCode.set(code,{studentId:student._id as mongoose.Types.ObjectId,masterId:master._id});
    }catch(e){stats.errors.push("Student row "+String(row.sourceRow)+": "+(e instanceof Error?e.message:"write failed"));}
   }
   const masterOps:unknown[]=[];for(const id of newMasters){const m=masterById.get(id)!;masterOps.push({insertOne:{document:m}});}for(const id of changedMasters){if(newMasters.has(id))continue;const m=masterById.get(id)!;masterOps.push({updateOne:{filter:{_id:new mongoose.Types.ObjectId(id)},update:{$set:{currentStCode:m.currentStCode,currentAdmissionDate:m.currentAdmissionDate,allRegistrationCodes:m.allRegistrationCodes,previousCodes:m.previousCodes,studentId:m.studentId,enrollments:m.enrollments}}}});}
    const studentOps:unknown[]=[];for(const id of newStudents){const s=studentById.get(id)!;studentOps.push({insertOne:{document:s}});}for(const id of changedStudents){if(newStudents.has(id))continue;const s=studentById.get(id)!;const guardedSet=guardStudentImportUpdate({masterId:s.masterId,normalizedStCode:s.normalizedStCode,regnNo:s.regnNo,previousCodes:s.previousCodes,currentCourse:s.currentCourse,admissionDate:s.admissionDate},s);studentOps.push({updateOne:{filter:{_id:new mongoose.Types.ObjectId(id)},update:{$set:guardedSet}}});}
   await Promise.all([
    safeBulk("Student master writes",()=>StudentMaster.bulkWrite(masterOps as Parameters<typeof StudentMaster.bulkWrite>[0],{ordered:false})),
    safeBulk("Student writes",()=>Student.bulkWrite(studentOps as Parameters<typeof Student.bulkWrite>[0],{ordered:false})),
    safeBulk("Identifier writes",()=>StudentIdentifier.bulkWrite(identifierOps as Parameters<typeof StudentIdentifier.bulkWrite>[0],{ordered:false})),
    safeBulk("Enrollment writes",()=>StudentEnrollment.bulkWrite(enrollmentOps as Parameters<typeof StudentEnrollment.bulkWrite>[0],{ordered:false})),
    safeBulk("Legacy enrollment writes",()=>Enrollment.bulkWrite(legacyOps as Parameters<typeof Enrollment.bulkWrite>[0],{ordered:false}))
   ]);
   processed+=chunk.length;await setProgress("Writing students");
  }
  const paymentCodes=[...new Set(payments.map(x=>normalizeLegacyCode(x.registrationCode)).filter(Boolean))] as string[];const paymentKeys=[...new Set(payments.map(x=>x.normalizedPaymentKey).filter(Boolean))] as string[];
  const [priorPayments,ledgerRows,payIdentifiers,payMasters,payStudents,payEnrollments]=await Promise.all([
   StudentFeePayment.find({normalizedPaymentKey:{$in:paymentKeys}}).select("normalizedPaymentKey studentId enrollmentId amountPaid paymentDate mrNo").lean(),
   FeeLedgerEntry.find({sourceFile:{$in:paymentKeys},sourceRow:1}).select("sourceFile").lean(),
   StudentIdentifier.find({normalizedCode:{$in:paymentCodes}}).select("studentId").lean(),
   StudentMaster.find({$or:[{currentStCode:{$in:paymentCodes}},{allRegistrationCodes:{$in:paymentCodes}}]}).lean(),
   Student.find({normalizedStCode:{$in:paymentCodes}}).lean(),
   StudentEnrollment.find({stCode:{$in:paymentCodes}}).lean()
  ]);
  const priorByKey=new Map(priorPayments.map(d=>[d.normalizedPaymentKey,d]));const ledgerKeys=new Set(ledgerRows.map(d=>d.sourceFile));const payIdentifierByCode=new Map(payIdentifiers.map(d=>[d.normalizedCode,d]));
  for(const d of payStudents)studentById.set(String(d._id),d as StudentState);
  for(const d of payMasters){const m=d as MasterState;masterById.set(String(m._id),m);masterByIdentity.set(m.identityKey,m);for(const code of m.allRegistrationCodes||[])if(code)masterByCode.set(code,m);}
  for(const d of payIdentifiers){const s=studentById.get(String(d.studentId));if(s&&s.masterId)studentByCode.set(d.normalizedCode,{studentId:d.studentId,masterId:s.masterId as mongoose.Types.ObjectId});}
  const paymentEnrollmentByCode=new Map<string,EnrollmentState>();for(const d of enrollmentByKey.values())if(!paymentEnrollmentByCode.has(d.stCode))paymentEnrollmentByCode.set(d.stCode,d);for(const d of payEnrollments)if(!paymentEnrollmentByCode.has(d.stCode))paymentEnrollmentByCode.set(d.stCode,d as EnrollmentState);
  const seenKeys=new Set(paymentKeys.filter(k=>priorByKey.has(k)));
  for(const chunk of batches(payments)){
   const paymentOps:unknown[]=[];const ledgerOps:unknown[]=[];const duplicateLedgerOps:unknown[]=[];const newMasters:unknown[]=[];const newStudents:unknown[]=[];const newIdentifiers:unknown[]=[];const newEnrollments:unknown[]=[];
   for(const row of chunk){
    try{
     const code=normalizeLegacyCode(row.registrationCode);const key=row.normalizedPaymentKey;if(!code||!key||!row.paymentDate){stats.errors.push("Payment row "+String(row.sourceRow)+": missing registration code, payment key or payment date.");continue;}
     const prior=priorByKey.get(key);
     if(prior||seenKeys.has(key)){
      stats.duplicatePaymentsSkipped++;
      if(!ledgerKeys.has(key)){duplicateLedgerOps.push({insertOne:{document:{studentId:prior?.studentId,enrollmentId:prior?.enrollmentId,studentIdentifier:code,kind:"PAYMENT",amountPaise:prior?.amountPaid||row.amountPaid,paidAt:prior?.paymentDate||new Date(row.paymentDate),receiptNumber:prior?.mrNo||row.mrNo,paymentMethod:"UNKNOWN",source:"IMPORT",sourceFile:key,sourceRow:1,createdBy:new mongoose.Types.ObjectId(actor.id)}}});ledgerKeys.add(key);}
      continue;
     }
     seenKeys.add(key);
     let link=studentByCode.get(code);
     if(!link){const identifier=payIdentifierByCode.get(code);if(identifier){const linkedStudent=studentById.get(String(identifier.studentId));let masterId=linkedStudent?.masterId as mongoose.Types.ObjectId|undefined;if(linkedStudent&&!masterId){const mk=identity(linkedStudent.fullName,String(linkedStudent.fatherName||""));let master=masterByIdentity.get(mk);if(!master){const id=new mongoose.Types.ObjectId();master={_id:id,fullName:linkedStudent.fullName,fatherName:String(linkedStudent.fatherName||""),identityKey:mk,primaryStCode:code,currentStCode:code,allRegistrationCodes:[code],previousCodes:[],enrollments:[]};masterById.set(String(id),master);masterByIdentity.set(mk,master);newMasters.push({insertOne:{document:master}});}master.studentId=identifier.studentId;masterId=master._id;linkedStudent.masterId=masterId;}if(masterId)link={studentId:identifier.studentId,masterId};}}
     if(!link){const name=String(row.studentName||"Unknown Legacy Student").trim();const mk=identity(name,"");let master=masterByIdentity.get(mk);if(!master){const id=new mongoose.Types.ObjectId();master={_id:id,fullName:name,fatherName:"",identityKey:mk,primaryStCode:code,currentStCode:code,allRegistrationCodes:[code],previousCodes:[],enrollments:[]};masterById.set(String(id),master);masterByIdentity.set(mk,master);newMasters.push({insertOne:{document:master}});}
      let student=master.studentId?studentById.get(String(master.studentId)):undefined;if(!student){const id=new mongoose.Types.ObjectId();student={_id:id,fullName:name,regnNo:code,normalizedStCode:code,studentNumber:code,studentCode:code,masterId:master._id,source:"IMPORT",sourceReferences:[batchId],legacyStatus:"LEGACY"};studentById.set(String(id),student);newStudents.push({insertOne:{document:student}});master.studentId=id;stats.legacyStudentsCreated++;}
      newIdentifiers.push({updateOne:{filter:{normalizedCode:code},update:{$setOnInsert:{studentId:student._id,code,normalizedCode:code,type:"LEGACY_STUDENT",source:"IMPORT"}},upsert:true}});link={studentId:student._id as mongoose.Types.ObjectId,masterId:master._id};studentByCode.set(code,link);
     }
     let enrollment=paymentEnrollmentByCode.get(code);
     if(!enrollment){const legacy=await Enrollment.findOne({registrationCode:code}).lean();const legacyCourse=legacy?.courseNameSnapshot||"Previous Course (Legacy)";const legacyFee=courseFeeForLegacyLabel(legacyCourse);const id=new mongoose.Types.ObjectId();enrollment={_id:id,studentId:link.studentId,masterId:link.masterId,stCode:code,course:legacyCourse,courseCategory:category(legacyCourse),semesterLabel:legacyCourse,admissionDate:legacy?.admissionDate,feeConfig:{totalFeePaise:legacyFee.totalFeePaise},summary:{totalFeePaise:legacyFee.totalFeePaise??0,totalPaidPaise:0,dueAmountPaise:legacyFee.totalFeePaise??0,feeStatus:"Not Paid"},status:legacy?"ACTIVE":"LEGACY",source:"IMPORT"};paymentEnrollmentByCode.set(code,enrollment);newEnrollments.push({insertOne:{document:enrollment}});}
     touchedEnrollmentIds.add(String(enrollment._id));
     paymentOps.push({updateOne:{filter:{normalizedPaymentKey:key},update:{$setOnInsert:{normalizedPaymentKey:key,financialYear:row.financialYear||"UNKNOWN",mrNo:row.mrNo||"0",normalizedStCode:code,amountPaid:row.amountPaid,paymentDate:new Date(row.paymentDate),enrollmentId:enrollment._id,studentId:link.studentId,sourceRow:row.sourceRow,sourceFile:batchId}},upsert:true}});
     ledgerOps.push({insertOne:{document:{studentId:link.studentId,enrollmentId:enrollment._id,studentIdentifier:code,kind:"PAYMENT",amountPaise:row.amountPaid,paidAt:new Date(row.paymentDate),receiptNumber:row.mrNo,paymentMethod:"UNKNOWN",source:"IMPORT",sourceFile:key,sourceRow:1,createdBy:new mongoose.Types.ObjectId(actor.id)}}});
    }catch(e){stats.errors.push("Payment row "+String(row.sourceRow)+": "+(e instanceof Error?e.message:"write failed"));}
   }
   const paymentResult=await StudentFeePayment.bulkWrite(paymentOps as Parameters<typeof StudentFeePayment.bulkWrite>[0],{ordered:false});const insertedIndexes=new Set(Object.keys(paymentResult.upsertedIds||{}).map(Number));const insertedLedgerOps=ledgerOps.filter((_,i)=>insertedIndexes.has(i));
   await Promise.all([
    safeBulk("Legacy master writes",()=>StudentMaster.bulkWrite(newMasters as Parameters<typeof StudentMaster.bulkWrite>[0],{ordered:false})),
    safeBulk("Legacy student writes",()=>Student.bulkWrite(newStudents as Parameters<typeof Student.bulkWrite>[0],{ordered:false})),
    safeBulk("Legacy identifier writes",()=>StudentIdentifier.bulkWrite(newIdentifiers as Parameters<typeof StudentIdentifier.bulkWrite>[0],{ordered:false})),
    safeBulk("Legacy enrollment writes",()=>StudentEnrollment.bulkWrite(newEnrollments as Parameters<typeof StudentEnrollment.bulkWrite>[0],{ordered:false})),
    safeBulk("Duplicate ledger writes",()=>FeeLedgerEntry.bulkWrite(duplicateLedgerOps as Parameters<typeof FeeLedgerEntry.bulkWrite>[0],{ordered:false})),
    safeBulk("Payment ledger writes",()=>FeeLedgerEntry.bulkWrite(insertedLedgerOps as Parameters<typeof FeeLedgerEntry.bulkWrite>[0],{ordered:false}))
   ]);
   stats.paymentsCreated+=paymentResult.upsertedCount||0;stats.duplicatePaymentsSkipped+=paymentOps.length-(paymentResult.upsertedCount||0);
   processed+=chunk.length;await setProgress("Writing payments");
  }
  const touchedIds=[...touchedEnrollmentIds].map(id=>new mongoose.Types.ObjectId(id));
  const [paidByEnrollment,feeEnrollments]=await Promise.all([
   FeeLedgerEntry.aggregate([{$match:{kind:"PAYMENT",enrollmentId:{$in:touchedIds}}},{$group:{_id:"$enrollmentId",paid:{$sum:"$amountPaise"}}}]),
   StudentEnrollment.find({_id:{$in:touchedIds}}).select("_id studentId feeConfig").lean()
  ]);
  const paidMap=new Map(paidByEnrollment.map(x=>[String(x._id),Number(x.paid)]));const totals=new Map<string,{fee:number;paid:number}>();const enrollmentOps:unknown[]=[];const studentOps:unknown[]=[];
  for(const en of feeEnrollments){const fee=Number(en.feeConfig?.totalFeePaise??0);const paid=paidMap.get(String(en._id))??0;const due=Math.max(0,fee-paid);enrollmentOps.push({updateOne:{filter:{_id:en._id},update:{$set:{"summary.totalFeePaise":fee,"summary.totalPaidPaise":paid,"summary.dueAmountPaise":due,"summary.feeStatus":due===0?"Paid":paid>0?"Partial":"Not Paid"}}}});const k=String(en.studentId);const t=totals.get(k)||{fee:0,paid:0};t.fee+=fee;t.paid+=paid;totals.set(k,t);}
  for(const [id,t] of totals){const due=Math.max(0,t.fee-t.paid);studentOps.push({updateOne:{filter:{_id:new mongoose.Types.ObjectId(id)},update:{$set:{totalFee:t.fee/100,totalPaid:t.paid/100,dueAmount:due/100,feeStatus:due===0?"Paid":t.paid>0?"Partial":"Not Paid"}}}});}
  await Promise.all([
   safeBulk("Fee summary writes",()=>StudentEnrollment.bulkWrite(enrollmentOps as Parameters<typeof StudentEnrollment.bulkWrite>[0],{ordered:false})),
   safeBulk("Student fee writes",()=>Student.bulkWrite(studentOps as Parameters<typeof Student.bulkWrite>[0],{ordered:false}))
  ]);
  processed=total;
  const summary={...stats,studentRows:students.length,paymentRows:payments.length};await StudentImportStaging.updateMany({batchId},{$set:{status:"COMMITTED",committedAt:new Date(),progress:{phase:"done",processed,total,percent:100}}});await ImportLog.create({batchId,fileName:meta.fileName,actorId:actor.id,status:"COMMITTED",stats:summary,warnings:meta.warnings||[],completedAt:new Date()});
  return NextResponse.json({success:true,batchId,stats:summary});
 }catch(error){const m=error instanceof Error?error.message:"";if(batchId)await StudentImportStaging.updateMany({batchId},{$set:{status:"FAILED"}}).catch(()=>{});if(m==="UNAUTHENTICATED")return NextResponse.json({error:"Authentication required."},{status:401});if(m==="FORBIDDEN")return NextResponse.json({error:"Import permission required."},{status:403});console.error("[import/commit]",error);return NextResponse.json({error:"Import commit failed. Review server logs and staged rows."},{status:500});}
}
