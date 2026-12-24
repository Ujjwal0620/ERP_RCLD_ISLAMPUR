import { requireSuperAdmin } from "@/lib/rbac";
import AccessControlCenter from "@/components/access-control/AccessControlCenter";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function AccessControlPage() {
  await requireSuperAdmin();
  return <AccessControlCenter />;
}
