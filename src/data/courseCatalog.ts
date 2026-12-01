export type CourseCatalogItem = {
  code: string;
  name: string;
  category: string;
  durationMonths: number;
  classesPerWeek: number;
  totalFee: number;
  admissionFee: number;
  registrationFee: number;
  idCardFee: number;
  labCharges: number;
  otherCharges: number;
  installmentCount: number;
  installmentAmount: number;
  durationLabel: string;
  requiredSkills: string[];
  aliases: string[];
};

const item = (
  code: string,
  name: string,
  category: string,
  durationMonths: number,
  classesPerWeek: number,
  totalFee: number,
  options: Partial<CourseCatalogItem> = {},
): CourseCatalogItem => ({
  code,
  name,
  category,
  durationMonths,
  classesPerWeek,
  totalFee,
  admissionFee: options.admissionFee ?? 0,
  registrationFee: options.registrationFee ?? 0,
  idCardFee: options.idCardFee ?? 0,
  labCharges: options.labCharges ?? 0,
  otherCharges: options.otherCharges ?? 0,
  installmentCount: options.installmentCount ?? 0,
  installmentAmount: options.installmentAmount ?? 0,
  durationLabel: options.durationLabel ?? `${durationMonths} months`,
  requiredSkills: options.requiredSkills ?? [],
  aliases: options.aliases ?? [],
});

export const courseCatalog: CourseCatalogItem[] = [
  item("SM-I", "SM-I (School Module I)", "School", 6, 3, 3500, { admissionFee: 500, installmentCount: 6, installmentAmount: 500 }),
  item("SM-II", "SM-II (School Module II)", "School", 6, 3, 3500, { admissionFee: 500, installmentCount: 6, installmentAmount: 500 }),
  item("SM-III", "SM-III (School Module III)", "School", 6, 3, 3600, { admissionFee: 600, installmentCount: 6, installmentAmount: 500 }),
  item("SM-IV", "SM-IV (School Module IV)", "School", 6, 3, 3600, { admissionFee: 600, installmentCount: 6, installmentAmount: 500 }),
  item("SM-V", "SM-V (School Module V)", "School", 6, 3, 3700, { admissionFee: 700, installmentCount: 6, installmentAmount: 500 }),
  item("SM-VI", "SM-VI (School Module VI)", "School", 6, 3, 3700, { admissionFee: 700, installmentCount: 6, installmentAmount: 500 }),
  item("SC-I", "SC-I (School Certificate)", "School", 6, 3, 3500, { admissionFee: 500, installmentCount: 6, installmentAmount: 500 }),
  item("ROBOTICS", "Robotics", "Technology", 12, 3, 13000, { admissionFee: 1000, installmentCount: 12, installmentAmount: 1000 }),
  item("DOM-III", "DOM-III", "Diploma", 15, 3, 9000, { installmentCount: 15, installmentAmount: 600 }),
  item("DOM-V", "DOM-V", "Diploma", 15, 3, 9000, { installmentCount: 15, installmentAmount: 600 }),
  item("DOM-VI", "DOM-VI", "Diploma", 15, 3, 9000, { installmentCount: 15, installmentAmount: 600 }),
  item("DOM-VII", "DOM-VII", "Diploma", 15, 3, 9000, { installmentCount: 15, installmentAmount: 600 }),
  item("DOM-VIII", "DOM-VIII", "Diploma", 15, 3, 9000, { installmentCount: 15, installmentAmount: 600 }),
  item("DOM-IX", "DOM-IX", "Diploma", 15, 3, 9000, { installmentCount: 15, installmentAmount: 600 }),
  item("DOM", "DOM (Diploma in Office Management)", "Diploma", 15, 3, 9000, { installmentCount: 15, installmentAmount: 600 }),
  item("CCA", "CCA (Certificate in Computer Application)", "Certificate", 3, 3, 2500),
  item("DCA", "DCA (Diploma in Computer Application)", "Diploma", 12, 3, 4500),
  item("ADCA", "ADCA (Advanced Diploma in Computer Application)", "Diploma", 12, 3, 6000),
  item("CCC", "CCC (Course on Computer Concepts)", "Certificate", 3, 3, 5000),
  item("CAO", "CAO (Computer Application & Office Management)", "Diploma", 6, 3, 5500),
  item("DWPD", "DWPD (Diploma in Web Page Design)", "Diploma", 6, 3, 12000),
  item("DCST", "DCST (Diploma in Computer Science & Technology)", "Diploma", 24, 3, 14000),
  item("DCAP", "DCAP (Diploma in Computer Application Programming)", "Diploma", 24, 3, 16500),
  item("DHNT", "DHNT (Diploma in Hardware & Networking Technology)", "Diploma", 18, 3, 20900),
  item("KIDS", "KIDS (Computer Learning for Kids)", "Junior", 6, 2, 24600),
];

export const courseCatalogByCode: Record<string, CourseCatalogItem> = Object.fromEntries(
  courseCatalog.map((course) => [course.code, course]),
);
