export type VoiceRoute = { path: string; label: string; aliases: string[] };

export const VOICE_ROUTES: VoiceRoute[] = [
  { path: "/dashboard", label: "Dashboard Home", aliases: ["dashboard", "home", "main dashboard", "overview", "dashboard home", "dashboard kholo"] },
  { path: "/dashboard/students", label: "Students", aliases: ["students", "student list", "all students", "student records", "open students", "students page", "students kholo"] },
  { path: "/dashboard/students/register", label: "Register Student", aliases: ["register student", "new student", "student registration", "new admission", "admission form", "add student", "open register student", "register form", "admission", "student register", "register student kholo"] },
  { path: "/dashboard/students/new", label: "New Student", aliases: ["new student form", "create student"] },
  { path: "/dashboard/students/pending", label: "Pending Admissions", aliases: ["pending admissions", "pending students", "pending admission", "pending"] },
  { path: "/dashboard/students/import", label: "Student Import", aliases: ["student import", "import students", "student bulk import"] },
  { path: "/dashboard/students/icards", label: "Student I-Cards", aliases: ["student icards", "i cards", "id cards", "icard list", "student id cards", "i card", "id card"] },
  { path: "/dashboard/students/photos", label: "Student Photos", aliases: ["student photos", "photos", "student photo"] },
  { path: "/dashboard/import", label: "Bulk Import Center", aliases: ["bulk import", "import center", "bulk import center", "import", "unified import", "payment import", "import page"] },
  { path: "/dashboard/photos", label: "Photo Manager", aliases: ["photo manager", "manage photos", "photo upload"] },
  { path: "/dashboard/batches", label: "Batches & Timetable", aliases: ["batches", "batch list", "timetable", "batch timetable", "open batches", "batch", "batches timetable"] },
  { path: "/dashboard/courses", label: "Courses", aliases: ["courses", "course list", "open courses", "course", "course master"] },
  { path: "/dashboard/course-content", label: "Course Content", aliases: ["course content", "content", "syllabus content", "course syllabus"] },
  { path: "/dashboard/subjects", label: "Subjects", aliases: ["subjects", "subject list", "subject master", "open subjects"] },
  { path: "/dashboard/fees", label: "Fees & Ledger", aliases: ["fees", "fee ledger", "ledger", "collect fee", "fee collection", "payments", "payment", "fee page", "fees page"] },
  { path: "/dashboard/dropouts", label: "Dropouts & Movement", aliases: ["dropouts", "dropout list", "student movement", "drop out", "dropout"] },
  { path: "/dashboard/referrals", label: "Referrals", aliases: ["referrals", "referral list", "referral", "reference"] },
  { path: "/dashboard/marketing", label: "Marketing CRM", aliases: ["marketing", "marketing crm", "crm", "marketing page"] },
  { path: "/dashboard/reports", label: "Reports & Analytics", aliases: ["reports", "analytics", "reports and analytics", "report"] },
  { path: "/dashboard/reports/synoptic", label: "Synoptic Report", aliases: ["synoptic", "synoptic report", "synoptic target report", "open synoptic", "collection report", "synoptic target"] },
  { path: "/dashboard/employees", label: "Employees", aliases: ["employees", "staff", "employee list", "employee", "open employees"] },
  { path: "/dashboard/employees/add", label: "Add Employee", aliases: ["add employee", "new employee", "employee add"] },
  { path: "/dashboard/employees/import", label: "Employee Import", aliases: ["employee import", "import employees"] },
  { path: "/dashboard/attendance", label: "Employee Attendance", aliases: ["attendance", "employee attendance", "staff attendance", "open attendance"] },
  { path: "/dashboard/student-attendance", label: "Student Attendance", aliases: ["student attendance", "batch attendance"] },
  { path: "/dashboard/id-card-issue", label: "ID Card Issue", aliases: ["id card issue", "issue id card", "id issue", "card issue"] },
  { path: "/dashboard/back-office", label: "Task Assignment", aliases: ["back office", "task assignment", "tasks", "back office tasks", "task page"] },
  { path: "/dashboard/settings", label: "Settings", aliases: ["settings", "setting", "open settings"] },
  { path: "/dashboard/settings/id-card-templates", label: "ID Card Templates", aliases: ["id card templates", "card templates", "templates", "id templates"] },
  { path: "/dashboard/ai", label: "AI Copilot", aliases: ["ai copilot", "ai", "copilot"] },
];

export function routeCatalogForPrompt(): string {
  return VOICE_ROUTES.map((r) => `- "${r.label}" => ${r.path} (aliases: ${r.aliases.join(", ")})`).join("\n");
}

export function resolveRouteFromText(text: string): string | null {
  const q = " " + text.toLowerCase().replace(/[^a-z0-9/ ]+/g, " ").replace(/\s+/g, " ").trim() + " ";
  let best: { path: string; score: number } | null = null;
  for (const route of VOICE_ROUTES) {
    for (const alias of route.aliases) {
      const a = " " + alias.toLowerCase().trim() + " ";
      if (!q.includes(a)) continue;
      const score = alias.length + (a.trim() === q.trim() ? 100 : 0);
      if (!best || score > best.score) best = { path: route.path, score };
    }
  }
  return best?.path ?? null;
}
