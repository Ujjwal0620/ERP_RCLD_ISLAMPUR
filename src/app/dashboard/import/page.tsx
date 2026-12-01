import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import ImportCenterClient from "@/components/import/ImportCenterClient";

export const dynamic = "force-dynamic";

export default async function ImportCenterPage() {
  try {
    await requirePermission("students.create");
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") redirect("/login");
    return <div className="notice-panel">Access restricted.</div>;
  }

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <p className="eyebrow">OPERATIONS / DATA PIPELINE</p>
          <h1>Bulk Import Center</h1>
          <p>Import the standard Admission List workbook and fee ledger with live progress, zero duplicates and full audit logs.</p>
        </div>
        <Link className="date-chip profile-back" href="/dashboard/students">Back to Students</Link>
      </div>
      <ImportCenterClient />
    </div>
  );
}
