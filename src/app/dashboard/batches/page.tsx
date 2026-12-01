import ModuleWorkspace, { type WorkspaceConfig } from "@/components/ModuleWorkspace";

const config: WorkspaceConfig = {
  eyebrow: "ACADEMIC OPERATIONS",
  title: "Batches & Timetable",
  description: "Create course batches, assign faculty and build conflict-checked weekly schedules.",
  notice: "The ZIP contains batch creation, weekly series, faculty assignment, roster, transfer and batch detail workflows. The current TypeScript project only has the timetable grid generator; batch persistence, faculty availability and schedule conflict checks remain to be implemented.",
  sections: [
    { title: "Batch register", description: "Manage active, planned and completed batches.", items: ["Course, batch name and capacity", "Start/end dates and batch status", "Search and filter batches"] },
    { title: "Weekly series and slots", description: "Build schedules using the institute's weekly timetable structure.", items: ["Seven-day and time-slot grid", "Series A/B/S/C assignment", "Prevent room, faculty and student conflicts"] },
    { title: "Faculty and roster", description: "Assign instructors and manage student membership.", items: ["Faculty skill and availability checks", "Student add/remove and transfer", "Maintain roster and movement history"] }
  ]
};
export default function Page() { return <ModuleWorkspace config={config} />; }
