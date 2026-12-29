import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import EmployeeShell, { type EmployeeNavItem } from "@/components/employee/EmployeeShell";

export const preferredRegion = "bom1";

export default async function EmployeeLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/employee/login");
  if (user.role !== "EMPLOYEE") redirect("/dashboard");

  const extra: EmployeeNavItem[] = [];
  const p = (k: string) => user.permissions.includes("*") || user.permissions.includes(k);
  if (p("students.view")) extra.push({ href: "/dashboard/students", label: "Students", icon: "module" });
  if (p("marketing.view") || p("marketing.manage")) extra.push({ href: "/dashboard/marketing", label: "Marketing CRM", icon: "module" });
  if (p("referrals.view") || p("referrals.manage")) extra.push({ href: "/dashboard/referrals", label: "Referrals", icon: "module" });
  if (p("fees.view") || p("fees.collect")) extra.push({ href: "/dashboard/fees", label: "Fees", icon: "module" });
  if (p("dropouts.view")) extra.push({ href: "/dashboard/dropouts", label: "Dropouts", icon: "module" });
  if (p("academics.view") || p("academics.manage")) extra.push({ href: "/dashboard/courses", label: "Courses", icon: "module" });

  const primaryNav: EmployeeNavItem[] = [
    { href: "/employee", label: "My Dashboard", icon: "dashboard" },
    { href: "/employee/batches", label: "My Batches", icon: "batches" },
    { href: "/employee/tasks", label: "My Tasks", icon: "tasks" },
    { href: "/employee/attendance", label: "My Attendance", icon: "attendance" },
    { href: "/employee/profile", label: "My Profile", icon: "profile" },
  ];

  return (
    <EmployeeShell
      user={{ name: user.name, employeeCode: user.employeeCode || "" }}
      primaryNav={primaryNav}
      extraNav={extra}
    >
      {children}
    </EmployeeShell>
  );
}
