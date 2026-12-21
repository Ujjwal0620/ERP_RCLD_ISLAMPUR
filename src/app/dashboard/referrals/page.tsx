import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import ReferralDirectoryClient from "@/components/referrals/ReferralDirectoryClient";

export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export default async function ReferralsPage() {
  try {
    await requirePermission("students.read");
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") redirect("/login");
    return <div className="notice-panel"><b>Access restricted</b><p>You do not have permission to view referrals.</p></div>;
  }
  return <ReferralDirectoryClient />;
}
