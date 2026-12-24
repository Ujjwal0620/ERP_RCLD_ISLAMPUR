import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import BrandLogo from "@/components/BrandLogo";
import SidebarToggle from "@/components/SidebarToggle";
import SidebarBackdrop from "@/components/SidebarBackdrop";
import LogoutButton from "@/app/dashboard/logout-button";
import {
  LayoutDashboard, CalendarDays, ListTodo, BookOpen, UserRound, ShieldCheck
} from "lucide-react";

export const preferredRegion = "bom1";

function NavLink({ href, icon: Icon, label }: { href: string; icon: React.ComponentType<{ size?: number }>; label: string }) {
  return <Link href={href} className="nav-link" title={label}><Icon size={17} /><span>{label}</span></Link>;
}

export default async function EmployeeLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/employee/login");
  if (user.role !== "EMPLOYEE") redirect("/dashboard");

  const extra: { href: string; label: string }[] = [];
  const p = (k: string) => user.permissions.includes("*") || user.permissions.includes(k);
  if (p("students.view")) extra.push({ href: "/dashboard/students", label: "Students" });
  if (p("marketing.view") || p("marketing.manage")) extra.push({ href: "/dashboard/marketing", label: "Marketing CRM" });
  if (p("referrals.view") || p("referrals.manage")) extra.push({ href: "/dashboard/referrals", label: "Referrals" });
  if (p("fees.view") || p("fees.collect")) extra.push({ href: "/dashboard/fees", label: "Fees" });
  if (p("dropouts.view")) extra.push({ href: "/dashboard/dropouts", label: "Dropouts" });
  if (p("academics.view") || p("academics.manage")) extra.push({ href: "/dashboard/courses", label: "Courses" });

  return <div className="erp-shell">
    <SidebarBackdrop />
    <aside className="erp-sidebar">
      <Link className="erp-brand" href="/employee"><BrandLogo compact /><span><b>RCLD ISLAMPUR</b><small>EMPLOYEE PORTAL</small></span></Link>
      <nav className="erp-navigation">
        <div className="nav-group">
          <div className="nav-caption">MY WORKSPACE</div>
          <NavLink href="/employee" icon={LayoutDashboard} label="My Dashboard" />
          <NavLink href="/employee/batches" icon={BookOpen} label="My Batches" />
          <NavLink href="/employee/tasks" icon={ListTodo} label="My Tasks" />
          <NavLink href="/employee/attendance" icon={CalendarDays} label="My Attendance" />
          <NavLink href="/employee/profile" icon={UserRound} label="My Profile" />
        </div>
        {extra.length > 0 ? <div className="nav-group">
          <div className="nav-caption">ASSIGNED OFFICE MODULES</div>
          {extra.map((item) => <Link key={item.href} href={item.href} className="nav-link" title={item.label}><ShieldCheck size={17} /><span>{item.label}</span></Link>)}
        </div> : null}
      </nav>
      <div className="sidebar-bottom"><div className="user-avatar">{user.name.slice(0, 1).toUpperCase()}</div><div className="user-meta"><b>{user.name}</b><small>Employee</small></div><LogoutButton /></div>
    </aside>
    <main className="erp-main">
      <header className="erp-topbar">
        <div className="topbar-identity"><SidebarToggle /><div><span className="topbar-kicker">RCLD ISLAMPUR / EMPLOYEE PORTAL</span><b>My workspace</b></div></div>
        <span className="secure-pill">● Secure session</span>
      </header>
      <div className="erp-content">{children}</div>
    </main>
  </div>;
}
