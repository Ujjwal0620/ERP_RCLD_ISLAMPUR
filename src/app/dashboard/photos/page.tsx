import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import PhotoManagerClient from "@/components/import/PhotoManagerClient";

export const dynamic = "force-dynamic";

export default async function PhotoManagerPage() {
  try {
    await requirePermission("students.update");
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") redirect("/login");
    return <div className="notice-panel">Access restricted.</div>;
  }

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">STUDENT MANAGEMENT / PHOTOS</p>
          <h1>Photo Manager</h1>
          <p>Match thousands of student photos by registration number and link them instantly to profiles and ID cards.</p>
        </div>
        <Link className="date-chip profile-back" href="/dashboard/import">Import Center</Link>
      </div>
      <PhotoManagerClient />
    </div>
  );
}
