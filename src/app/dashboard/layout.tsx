import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import BrandLogo from "@/components/BrandLogo";
import GlobalQuickSearch from "@/components/GlobalQuickSearch";
import SidebarToggle from "@/components/SidebarToggle";
import SidebarBackdrop from "@/components/SidebarBackdrop";
import {
  LayoutDashboard, Users, BookOpen, CalendarDays, Settings, BrainCircuit, ClipboardCheck,
  CreditCard, IdCard, UserRound, CalendarRange, Library, BookMarked, Megaphone, Handshake,
  ListTodo, UserMinus, ChartNoAxesCombined, FileSpreadsheet, Images, ShieldAlert, ShieldCheck
} from "lucide-react";
import LogoutButton from "./logout-button";
import { VoiceAssistantProvider } from "@/components/voice/VoiceAssistantProvider";
import VoiceAssistantDock from "@/components/voice/VoiceAssistantDock";

export const preferredRegion = "bom1";

type NavItem = { href: string; label: string; icon: React.ComponentType<{ size?: number }>; permission?: string };
type NavGroup = { label: string; items: NavItem[] };

const groups: NavGroup[] = [
  { label: "MAIN", items: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard.view" },
    { href: "/dashboard/students", label: "Students", icon: Users, permission: "students.view" },
    { href: "/dashboard/students/pending", label: "Pending Admissions", icon: ClipboardCheck, permission: "students.view" },
    { href: "/dashboard/import", label: "Bulk Import Center", icon: FileSpreadsheet, permission: "students.import" },
    { href: "/dashboard/photos", label: "Photo Manager", icon: Images, permission: "photos.manage" },
    { href: "/dashboard?audit=conflicts", label: "Data Audit", icon: ShieldAlert, permission: "students.view" },
    { href: "/dashboard/ai", label: "AI Copilot", icon: BrainCircuit, permission: "voice.use" }
  ] },
  { label: "ID CARDS", items: [
    { href: "/dashboard/students/icards", label: "I-Cards", icon: IdCard, permission: "icards.view" },
    { href: "/dashboard/id-card-issue", label: "ID Card Issue", icon: CreditCard, permission: "icards.manage" },
    { href: "/dashboard/settings/id-card-templates", label: "ID Card Templates", icon: Settings, permission: "icards.manage" }
  ] },
  { label: "ACADEMICS", items: [
    { href: "/dashboard/courses", label: "Courses", icon: BookOpen, permission: "academics.view" },
    { href: "/dashboard/course-content", label: "Course Content", icon: Library, permission: "academics.view" },
    { href: "/dashboard/subjects", label: "Subjects", icon: BookMarked, permission: "academics.view" },
    { href: "/dashboard/student-attendance", label: "Student Attendance", icon: ClipboardCheck, permission: "batches.attendance" },
    { href: "/dashboard/batches", label: "Batches & Timetable", icon: CalendarRange, permission: "batches.view_all" }
  ] },
  { label: "MARKETING", items: [
    { href: "/dashboard/marketing", label: "Marketing CRM", icon: Megaphone, permission: "marketing.view" },
    { href: "/dashboard/referrals", label: "Referrals", icon: Handshake, permission: "referrals.view" }
  ] },
  { label: "OPERATIONS", items: [
    { href: "/dashboard/back-office", label: "Task Assignment", icon: ListTodo, permission: "tasks.assign_all" },
    { href: "/dashboard/dropouts", label: "Dropouts & Movement", icon: UserMinus, permission: "dropouts.view" },
    { href: "/dashboard/reports", label: "Reports & Analytics", icon: ChartNoAxesCombined, permission: "reports.daily" },
    { href: "/dashboard/reports/synoptic", label: "Synoptic Target Report", icon: ChartNoAxesCombined, permission: "reports.synoptic" },
    { href: "/dashboard/employees", label: "Employees", icon: UserRound, permission: "employees.view" },
    { href: "/dashboard/attendance", label: "Employee Attendance", icon: CalendarDays, permission: "attendance.manage_all" },
    { href: "/dashboard/access-control", label: "Access Control", icon: ShieldCheck, permission: "access_control.manage" },
    { href: "/dashboard/settings", label: "Settings", icon: Settings, permission: "dashboard.view" }
  ] }
];

function can(user: { role: string; permissions: string[] }, perm?: string) {
  if (!perm) return true;
  if (user.role === "SUPER_ADMIN") return true;
  return user.permissions.includes("*") || user.permissions.includes(perm);
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const isEmployee = user.role === "EMPLOYEE";
  // Employees use /employee portal; only allow them into dashboard shell for explicitly granted module deep-links.
  // (Middleware already blocks /dashboard home and sensitive areas for employees.)
  const visibleGroups = isEmployee
    ? [
        { label: "MY PORTAL", items: [
          { href: "/employee", label: "My Dashboard", icon: LayoutDashboard, permission: undefined as string | undefined },
          { href: "/employee/batches", label: "My Batches", icon: BookOpen, permission: undefined as string | undefined },
          { href: "/employee/tasks", label: "My Tasks", icon: ListTodo, permission: undefined as string | undefined },
          { href: "/employee/attendance", label: "My Attendance", icon: CalendarDays, permission: undefined as string | undefined },
        ] },
        ...groups.map((g) => ({ ...g, items: g.items.filter((it) => it.href !== "/dashboard" && it.href !== "/dashboard/access-control" && it.href !== "/dashboard/settings" && can(user, it.permission)) })).filter((g) => g.items.length > 0),
      ]
    : groups.map((g) => ({ ...g, items: g.items.filter((it) => can(user, it.permission)) })).filter((g) => g.items.length > 0);

  const roleLabel = user.role === "SUPER_ADMIN" ? "Super Admin" : user.role === "OFFICE_ADMIN" ? "Office Admin" : "Employee";

  return <VoiceAssistantProvider>
    <div className="erp-shell">
      <SidebarBackdrop />
      <aside className="erp-sidebar">
        <Link className="erp-brand" href="/dashboard"><BrandLogo compact /><span><b>RCLD ISLAMPUR</b><small>INSTITUTE ERP</small></span></Link>
        <nav className="erp-navigation">{visibleGroups.map((group) => <div className="nav-group" key={group.label}><div className="nav-caption">{group.label}</div>{group.items.map((item) => { const Icon = item.icon; return <Link key={item.href} href={item.href} className="nav-link" title={item.label}><Icon size={17} /><span>{item.label}</span></Link>; })}</div>)}</nav>
        <div className="sidebar-bottom"><div className="user-avatar">{user.name.slice(0, 1).toUpperCase()}</div><div className="user-meta"><b>{user.name}</b><small>{roleLabel}</small></div><LogoutButton /></div>
      </aside>
      <main className="erp-main">
        <header className="erp-topbar">
          <div className="topbar-identity"><SidebarToggle /><div><span className="topbar-kicker">RCLD ISLAMPUR / WORKSPACE</span><b>Institute management</b></div></div>
          <GlobalQuickSearch />
          <span className="secure-pill">● Secure session</span>
        </header>
        <div className="erp-content">{children}</div>
      </main>
      <VoiceAssistantDock />
    </div>
  </VoiceAssistantProvider>;
}
