import {NextResponse} from "next/server";
import {requirePermission} from "@/lib/auth";
import {workbookSheets} from "@/lib/import/workbook";
export const runtime="nodejs";
export async function POST(request:Request){
 try{await requirePermission("students.create");const form=await request.formData();const file=form.get("file");if(!(file instanceof File))return NextResponse.json({error:"Choose an Excel or CSV workbook."},{status:400});
 const ext=file.name.toLowerCase().split(".").pop();if(!["xlsx","xls","csv"].includes(ext||""))return NextResponse.json({error:"Supported formats are .xlsx, .xls and .csv."},{status:400});
 if(file.size>25*1024*1024)return NextResponse.json({error:"Workbook exceeds the 25 MB upload limit."},{status:413});
 const result=workbookSheets(Buffer.from(await file.arrayBuffer()),file.name);if(!result.studentSheet)return NextResponse.json({error:"No student sheet could be detected."},{status:422});
 return NextResponse.json({success:true,fileName:result.fileName,sheets:result.sheets,studentSheet:result.studentSheet,paymentSheet:result.paymentSheet,studentMapping:result.studentMapping,paymentMapping:result.paymentMapping});
 }catch(error){const m=error instanceof Error?error.message:"";if(m==="UNAUTHENTICATED")return NextResponse.json({error:"Authentication required."},{status:401});if(m==="FORBIDDEN")return NextResponse.json({error:"Import permission required."},{status:403});console.error("[import/analyze]",error);return NextResponse.json({error:"Unable to analyze workbook."},{status:500});}
}
