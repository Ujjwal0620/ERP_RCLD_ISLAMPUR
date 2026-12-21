import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { z } from "zod";
import { connectToDatabase } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { writeDeletionBackup } from "@/lib/data-safety";
import { STUDENT_LIST_FIELDS, normalizeStudentRecord, studentDownloadedFilter, studentSearchFilter, toIdCardStudents } from "@/lib/id-card-data";
import { getCourseOptions } from "@/lib/course-options";
import { studentIdCardSortPipeline } from "@/lib/student-sort";
import { pickStudentWriteData } from "@/lib/student-write-data";
import { resolveStudentReferralInput } from "@/lib/referrals/resolve-student-referral";
import { firstStCode } from "@/lib/import/canonical";
import Student from "@/models/Student";
import StudentIdentifier from "@/models/StudentIdentifier";
import Enrollment from "@/models/Enrollment";
export const runtime="nodejs";
export const preferredRegion = "bom1";
const querySchema=z.object({
  q:z.string().trim().max(100).optional(),
  status:z.enum(["ACTIVE","INACTIVE","ARCHIVED"]).optional(),
  course:z.string().trim().max(160).optional(),
  downloaded:z.enum(["downloaded","not-downloaded"]).optional(),
  page:z.string().optional().default("1"),
  limit:z.string().optional().default("100")
});
const PAGE_SIZES=[25,50,100,500];
export async function GET(request:Request){
  try{
    await requirePermission("students.read");
    const params=Object.fromEntries(new URL(request.url).searchParams.entries());
    const parsed=querySchema.safeParse(params);
    if(!parsed.success)return NextResponse.json({error:"Invalid search parameters."},{status:400});
    await connectToDatabase();
    const {q,status,course,downloaded}=parsed.data;
    const page=Math.max(1,Math.min(10000,Number.parseInt(parsed.data.page,10)||1));
    const requestedLimit=Number.parseInt(parsed.data.limit,10);
    const limit=PAGE_SIZES.includes(requestedLimit)?requestedLimit:100;
    const filter:Record<string,unknown>=status==="ARCHIVED"?{status:"ARCHIVED"}:status==="INACTIVE"?{status:"INACTIVE"}:status==="ACTIVE"?{status:{$in:["ACTIVE","Registered"]}}:{status:{$ne:"ARCHIVED"}};
    const clauses:Record<string,unknown>[]=[];
    if(q){
      const regex=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"i");
      const matched=await StudentIdentifier.find({$or:[{normalizedCode:regex},{code:regex}]}).select("studentId").limit(500).lean();
      clauses.push(studentSearchFilter(q,matched.map(x=>x.studentId)));
    }
    if(course){
      const matches=await Enrollment.find({courseNameSnapshot:course,status:"ACTIVE"}).select("studentId").lean();
      clauses.push({$or:[{currentCourse:course},{courseName:course},{course},{courseCode:course},{_id:{$in:matches.map(x=>x.studentId)}}]});
    }
    const downloadClause=studentDownloadedFilter(downloaded);
    if(Object.keys(downloadClause).length)clauses.push(downloadClause);
    if(clauses.length)filter.$and=clauses;
    const [rawStudents,total,courseOptions]=await Promise.all([
      Student.aggregate(studentIdCardSortPipeline(filter,(page-1)*limit,limit,STUDENT_LIST_FIELDS)),
      Student.countDocuments(filter),
      getCourseOptions()
    ]);
    const ids=rawStudents.map(s=>s._id);
    const [codes,enrollments]=await Promise.all([
      StudentIdentifier.find({studentId:{$in:ids}}).select("studentId code type isPrimary").lean(),
      Enrollment.find({studentId:{$in:ids},status:"ACTIVE"}).select("studentId courseNameSnapshot registrationCode").lean()
    ]);
    const cardStudents=toIdCardStudents(rawStudents as Record<string,unknown>[],codes,enrollments);
    // Group once; filtering inside the row map was O(rows × identifiers).
    const identifiersByStudent=new Map<string,typeof codes>();
    for(const item of codes){
      const key=String(item.studentId);
      const list=identifiersByStudent.get(key);
      if(list)list.push(item);else identifiersByStudent.set(key,[item]);
    }
    const enrollmentsByStudent=new Map<string,typeof enrollments>();
    for(const item of enrollments){
      const key=String(item.studentId);
      const list=enrollmentsByStudent.get(key);
      if(list)list.push(item);else enrollmentsByStudent.set(key,[item]);
    }
    return NextResponse.json({
      items:rawStudents.map((raw,index)=>({
        ...normalizeStudentRecord(raw),
        id:String(raw._id),
        stCode:firstStCode(raw.stCode,raw.normalizedStCode,raw.studentNumber,raw.regnNo,cardStudents[index]?.registration),
        photoUrl:cardStudents[index]?.photoUrl||"",
        identifiers:(identifiersByStudent.get(String(raw._id))??[]).map(c=>({code:c.code,type:c.type,primary:c.isPrimary})),
        activeEnrollments:(enrollmentsByStudent.get(String(raw._id))??[]).map(e=>({course:e.courseNameSnapshot,registrationCode:e.registrationCode})),
        idCardStudent:cardStudents[index]
      })),
      courseOptions,
      pagination:{page,limit,total,pages:Math.ceil(total/limit)}
    });
  }catch(error){
    const message=error instanceof Error?error.message:"";
    if(message==="UNAUTHENTICATED")return NextResponse.json({error:"Authentication required."},{status:401});
    if(message==="FORBIDDEN")return NextResponse.json({error:"You do not have permission to view students."},{status:403});
    console.error("[students/list]",message);
    return NextResponse.json({error:"Unable to load student records."},{status:500});
  }
}

const createSchema = z.object({
  fullName: z.string().trim().max(160).optional().default(""),
  identifier: z.string().trim().max(80).optional().default("")
});
export async function POST(request: Request) {
  try {
    const actor = await requirePermission("students.create");
    const body = await request.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Check the required student fields and try again.", issues: parsed.error.flatten() }, { status: 400 });
    await connectToDatabase();
    const data = pickStudentWriteData(body);
    const referral = await resolveStudentReferralInput(body as Record<string, unknown>);
    if (referral && "error" in referral) {
      return NextResponse.json({ ok: false, error: referral.error }, { status: referral.status });
    }
    if (referral) {
      data.referralId = referral.referralId;
      data.referralName = referral.referralName;
      data.marketingEmployeeId = referral.marketingEmployeeId;
      data.marketingEmployeeName = referral.marketingEmployeeName;
      data.reference = referral.reference;
    }
    const normalized = String(body.identifier || body.registrationCode || data.studentNumber || "").replace(/\s+/g, "").toUpperCase();
    if (normalized) {
      // Identifiers can outlive a student deleted directly in the database.
      // Prune those orphans before saying the code is taken.
      const identifiers = await StudentIdentifier.find({ normalizedCode: normalized }).select("_id studentId").lean();
      if (identifiers.length) {
        const liveStudents = await Student.find({ _id: { $in: identifiers.map((item) => item.studentId) } }).select("_id").lean();
        const liveIds = new Set(liveStudents.map((student) => String(student._id)));
        const staleDocs = identifiers.filter((item) => !liveIds.has(String(item.studentId)));
        if (staleDocs.length) {
          await writeDeletionBackup({
            area: "orphan-student-identifiers",
            requestedBy: actor.id,
            filters: { normalizedCode: normalized },
            documents: { identifiers: staleDocs },
          });
          await StudentIdentifier.deleteMany({ _id: { $in: staleDocs.map((item) => item._id) } });
        }
      }
      const codeTaken = await Student.exists({ $or: [{ stCode: normalized }, { normalizedStCode: normalized }, { studentNumber: normalized }] });
      const identifierTaken = await StudentIdentifier.exists({ normalizedCode: normalized });
      if (codeTaken || identifierTaken) return NextResponse.json({ error: "This registration/legacy code is already linked to another record." }, { status: 409 });
    }
    if (normalized) {
      data.studentNumber = normalized;
      data.studentCode = normalized;
      data.normalizedStCode = normalized;
      data.currentStCode = normalized;
      // Keep the canonical `stCode` filled so lists, dashboards, exports and the
      // public student pages show the registration number instead of a blank.
      if (!String(data.stCode ?? "").trim()) data.stCode = normalized;
      data.stCodeNumeric = Number(normalized.replace(/[^0-9]/g, "")) || 0;
    }
    const phoneNumbers = [...new Set([data.phone, data.mobileNumber, data.studentMobile, data.guardianContactNumber].filter(Boolean))].map(String);
    const student = await Student.create({
      ...data,
      fullName: parsed.data.fullName || String(data.fullName ?? ""),
      phoneNumbers,
      source: "MANUAL",
      createdBy: new mongoose.Types.ObjectId(actor.id),
      updatedBy: new mongoose.Types.ObjectId(actor.id)
    });
    try { if (normalized) await StudentIdentifier.create({ studentId: student._id, code: String(body.identifier || normalized), normalizedCode: normalized, type: "REGISTRATION", source: "MANUAL", isPrimary: true }); }
    catch (error) { await Student.deleteOne({ _id: student._id }); throw error; }
    return NextResponse.json({ ok: true, id: String(student._id) }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "UNAUTHENTICATED") return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    if (message === "FORBIDDEN") return NextResponse.json({ error: "You do not have permission to create student records." }, { status: 403 });
    console.error("[students/create]", message);
    return NextResponse.json({ error: "Unable to create student record. Check duplicate registration codes and database availability." }, { status: 500 });
  }
}