import { requirePermission } from "@/lib/auth";
import FeeReceiptWorkspace from "@/components/students/FeeReceiptWorkspace";

export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

type Props = { searchParams: Promise<{ stCode?: string; name?: string; course?: string }> };

export default async function FeeEntryPage({ searchParams }: Props) {
  try { await requirePermission("students.update"); } catch { return <div className="notice-panel">Access restricted.</div>; }
  const params = await searchParams;
  return <section className="page-stack">
    <div className="page-heading"><div><span className="eyebrow">FEES / RECEIPT</span><h1>Fee Entry &amp; Receipt</h1><p>Search a student, add an itemized payment, then print an A4 portrait receipt.</p></div></div>
    <FeeReceiptWorkspace initialStCode={params.stCode} initialName={params.name} initialCourse={params.course} />
  </section>;
}
