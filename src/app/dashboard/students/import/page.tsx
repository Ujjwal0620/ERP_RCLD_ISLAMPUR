import {requirePermission} from "@/lib/auth";
import {redirect} from "next/navigation";
import Link from "next/link";
import {ArrowLeft} from "lucide-react";
import BulkStudentImportClient from "@/components/students/BulkStudentImportClient";
export const dynamic="force-dynamic";
export default async function StudentImportPage(){
 try{await requirePermission("students.create");}
 catch(error){if(error instanceof Error&&error.message==="UNAUTHENTICATED")redirect("/login");return <div className="notice-panel"><b>Access restricted</b><p>You do not have permission to import student records.</p></div>;}
 return <section><div className="page-heading"><div><span className="eyebrow">STUDENT MANAGEMENT / DATA MIGRATION</span><h1>Bulk import students</h1><p>Analyze, map, preview and commit admission and fee-payment workbooks.</p></div><Link href="/dashboard/students" className="date-chip profile-back"><ArrowLeft size={14}/> Back to students</Link></div><BulkStudentImportClient/></section>;
}
