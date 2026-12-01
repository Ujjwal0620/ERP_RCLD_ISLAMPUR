import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import ICardTemplateStudio from "./studio";
export const dynamic = "force-dynamic";
export default async function ICardTemplateSettingsPage() {
  try {
    const user = await requireUser();
    if (user.role !== "SUPER_ADMIN") return <section className="notice-panel"><b>Super admin only</b><p>Only the super admin can configure institute ID card templates.</p></section>;
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") redirect("/login");
    throw error;
  }
  return <ICardTemplateStudio />;
}
