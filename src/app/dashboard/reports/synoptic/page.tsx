import { requirePermission } from "@/lib/auth";
import SynopticReportClient from "@/components/reports/SynopticReportClient";

export const runtime = "nodejs";
export const preferredRegion = "bom1";

export default async function SynopticReportPage() {
  try {
    await requirePermission("students.read");
  } catch {
    return <div className="notice-panel">Access restricted.</div>;
  }

  return <SynopticReportClient />;
}
