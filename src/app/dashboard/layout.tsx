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
  ListTodo, UserMinus, ChartNoAxesCombined, FileSpreadsheet, Images, ShieldAlert
} from "lucide-react";
import LogoutButton from "./logout-button";
import { VoiceAssistantProvider } from "@/components/voice/VoiceAssistantProvider";
import VoiceAssistantDock from "@/components/voice/VoiceAssistantDock";

export const preferredRegion = "bom1";

const groups = [
  { label: "MAIN", items: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/dashboard/students", label: "Students", icon: Users },
    { href: "/dashboard/students/pending", label: "Pending Admissions", icon: ClipboardCheck },
    { href: "/dashboard/import", label: "Bulk Import Center", icon: FileSpreadsheet },
    { href: "/dashboard/photos", label: "Photo Manager", icon: Images },
    { href: "/dashboard?audit=conflicts", label: "Data Audit", icon: ShieldAlert },
    { href: "/dashboard/ai", label: "AI Copilot", icon: BrainCircuit }
  ] },
  { label: "ID CARDS", items: [
    { href: "/dashboard/students/icards", label: "I-Cards", icon: IdCard },
    { href: "/dashboard/id-card-issue", label: "ID Card Issue", icon: CreditCard },
    { href: "/dashboard/settings/id-card-templates", label: "ID Card Templates", icon: Settings }
  ] },
  { label: "ACADEMICS", items: [
    { href: "/dashboard/courses", label: "Courses", icon: BookOpen },
    { href: "/dashboard/course-content", label: "Course Content", icon: Library },
    { href: "/dashboard/subjects", label: "Subjects", icon: BookMarked },
    { href: "/dashboard/student-attendance", label: "Student Attendance", icon: ClipboardCheck },
    { href: "/dashboard/batches", label: "Batches & Timetable", icon: CalendarRange }
  ] },
  { label: "MARKETING", items: [
    { href: "/dashboard/marketing", label: "Marketing CRM", icon: Megaphone },
    { href: "/dashboard/referrals", label: "Referrals", icon: Handshake }
  ] },
  { label: "OPERATIONS", items: [
    { href: "/dashboard/back-office", label: "Task Assignment", icon: ListTodo },
    { href: "/dashboard/dropouts", label: "Dropouts & Movement", icon: UserMinus },
    { href: "/dashboard/reports", label: "Reports & Analytics", icon: ChartNoAxesCombined },
    { href: "/dashboard/reports/synoptic", label: "Synoptic Target Report", icon: ChartNoAxesCombined },
    { href: "/dashboard/employees", label: "Employees", icon: UserRound },
    { href: "/dashboard/attendance", label: "Employee Attendance", icon: CalendarDays },
    { href: "/dashboard/settings", label: "Settings", icon: Settings }
  ] }
];

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <VoiceAssistantProvider>
    <div className="erp-shell">
      <SidebarBackdrop />
      <aside className="erp-sidebar">
        <Link className="erp-brand" href="/dashboard"><BrandLogo compact /><span><b>RCLD ISLAMPUR</b><small>INSTITUTE ERP</small></span></Link>
        <nav className="erp-navigation">{groups.map((group) => <div className="nav-group" key={group.label}><div className="nav-caption">{group.label}</div>{group.items.map((item) => { const Icon = item.icon; return <Link key={item.href} href={item.href} className="nav-link" title={item.label}><Icon size={17} /><span>{item.label}</span></Link>; })}</div>)}</nav>
        <div className="sidebar-bottom"><div className="user-avatar">{user.name.slice(0, 1).toUpperCase()}</div><div className="user-meta"><b>{user.name}</b><small>{user.role === "SUPER_ADMIN" ? "Super Admin" : "Employee"}</small></div><LogoutButton /></div>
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
