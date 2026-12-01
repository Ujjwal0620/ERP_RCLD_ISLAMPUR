import { courseCatalog } from "@/data/courseCatalog";

export type CourseContentSeedItem = {
  courseCode: string;
  subjectCode: string;
  title: string;
  term: string;
  description: string;
  modules: Array<{
    title: string;
    sequence: number;
    description: string;
    topics: Array<{ title: string; type: "THEORY" | "PRACTICAL" | "PROJECT"; hours: number }>;
  }>;
};

const baseModule = (courseName: string): CourseContentSeedItem["modules"] => [
  {
    title: "Computer Fundamentals",
    sequence: 1,
    description: `Foundations of computing for ${courseName}.`,
    topics: [
      { title: "Introduction to computers", type: "THEORY" as const, hours: 4 },
      { title: "Windows operating system", type: "PRACTICAL" as const, hours: 6 },
      { title: "File & folder management", type: "PRACTICAL" as const, hours: 4 }
    ]
  },
  {
    title: "Office Productivity",
    sequence: 2,
    description: "Word processing, spreadsheets and presentations.",
    topics: [
      { title: "Document formatting", type: "PRACTICAL" as const, hours: 6 },
      { title: "Spreadsheet formulas", type: "PRACTICAL" as const, hours: 8 },
      { title: "Presentation design", type: "PRACTICAL" as const, hours: 4 }
    ]
  },
  {
    title: "Internet & Communication",
    sequence: 3,
    description: "Internet tools, email and digital citizenship.",
    topics: [
      { title: "Web browsing & search", type: "THEORY" as const, hours: 3 },
      { title: "Email & cloud storage", type: "PRACTICAL" as const, hours: 4 }
    ]
  }
];

const programmingModule: CourseContentSeedItem["modules"][number] = {
  title: "Programming Basics",
  sequence: 4,
  description: "Problem solving with structured programming.",
  topics: [
    { title: "Algorithms & flowcharts", type: "THEORY" as const, hours: 5 },
    { title: "Variables, loops and conditions", type: "PRACTICAL" as const, hours: 10 },
    { title: "Mini project", type: "PROJECT" as const, hours: 8 }
  ]
};

export const courseContentSeed: CourseContentSeedItem[] = courseCatalog.map((course) => {
  const modules = [...baseModule(course.name)];
  if (["DCA", "ADCA", "DCST", "DCAP", "CCA", "CAO", "SM-V", "SM-VI"].includes(course.code)) {
    modules.push(programmingModule);
  }
  return {
    courseCode: course.code,
    subjectCode: `${course.code}-CORE`,
    title: `${course.code} Core Syllabus`,
    term: course.durationLabel,
    description: `Official RCLD syllabus outline for ${course.name}.`,
    modules
  };
});
