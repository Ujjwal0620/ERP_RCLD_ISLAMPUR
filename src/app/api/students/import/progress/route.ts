import {NextResponse} from "next/server";
import {requirePermission} from "@/lib/auth";
import {connectToDatabase} from "@/lib/db";
import StudentImportStaging from "@/models/StudentImportStaging";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(request:Request){
 try{
  const actor=await requirePermission("students.create");const batchId=new URL(request.url).searchParams.get("batchId");if(!batchId)return NextResponse.json({error:"A batchId is required."},{status:400});
  await connectToDatabase();const meta=await StudentImportStaging.findOne({batchId,createdBy:actor.id,kind:"META"}).select("status progress counts").lean();if(!meta)return NextResponse.json({error:"Import batch was not found."},{status:404});
  return NextResponse.json({status:meta.status,progress:meta.progress||{},counts:meta.counts||{}});
 }catch(error){const m=error instanceof Error?error.message:"";if(m==="UNAUTHENTICATED")return NextResponse.json({error:"Authentication required."},{status:401});if(m==="FORBIDDEN")return NextResponse.json({error:"Import permission required."},{status:403});console.error("[import/progress]",error);return NextResponse.json({error:"Unable to read import progress."},{status:500});}
}
