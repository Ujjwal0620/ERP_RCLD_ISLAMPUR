export type IdCardCategory = "Diploma" | "Coding for Kids";

export type IdCardStudent = {
  id: string;
  name: string;
  fatherName: string;
  registration: string;
  regnNo: string;
  idCardNumber: string;
  isIdDownloaded: boolean;
  course: string;
  courseCode?: string;
  session?: string;
  admissionDate?: string | null;
  phone: string;
  wardVillage?: string;
  postOffice?: string;
  policeStation?: string;
  district?: string;
  address?: string;
  photoUrl: string;
  batch?: string;
  formNo?: string;
  templateName?: string;
  cardCategory?: IdCardCategory;
};

export type TemplateInfo = { key: string; filename: string; name: string; width: number; height: number; category: IdCardCategory };

export const TEMPLATES: TemplateInfo[] = [
  { key: "diploma", filename: "ID Card Diploma.jpg", name: "Diploma Template", width: 638, height: 1004, category: "Diploma" },
  ...[1, 2, 3, 4, 5, 6].map(n => ({ key: `cfk-sm-${n}`, filename: `ID Card Sem-${n}.jpg`, name: `Coding for Kids — Sem ${n}`, width: 639, height: 1005, category: "Coding for Kids" as const })),
  { key: "robotics-1", filename: "ID Card Robotics 1st year.jpg", name: "Robotics — 1st Year", width: 639, height: 1005, category: "Coding for Kids" },
  { key: "robotics-2", filename: "ID Card Robotics 2nd year.jpg", name: "Robotics — 2nd Year", width: 639, height: 1005, category: "Coding for Kids" },
  { key: "robotics-3", filename: "ID Card Robotics 3rd year.jpg", name: "Robotics — 3rd Year", width: 639, height: 1005, category: "Coding for Kids" },
  { key: "school-course", filename: "ID Card School Course.jpg", name: "School Course", width: 639, height: 1005, category: "Coding for Kids" }
];

const DIPLOMA_FONT = '"Times New Roman", Georgia, "Liberation Serif", serif';
const CFK_FONT = '"Arial Narrow", "Liberation Sans Narrow", "Roboto Condensed", sans-serif';

const ACCENTS: Record<string, string> = {
  "ID Card Sem-1.jpg": "#EB268F",
  "ID Card Sem-2.jpg": "#00A85A",
  "ID Card Sem-3.jpg": "#0098DB",
  "ID Card Sem-4.jpg": "#F58634",
  "ID Card Sem-5.jpg": "#A53692",
  "ID Card Sem-6.jpg": "#CB7246",
  "ID Card Robotics 1st year.jpg": "#C88A00",
  "ID Card Robotics 2nd year.jpg": "#0098DB",
  "ID Card Robotics 3rd year.jpg": "#6BA624",
  "ID Card School Course.jpg": "#EC3237"
};

const romanNumbers: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 };

export function templateByName(name?: string | null) {
  return TEMPLATES.find(template => template.filename.toLowerCase() === String(name || "").toLowerCase());
}

export function recommendTemplate(course: string, courseCode?: string) {
  const text = `${course || ""} ${courseCode || ""}`.toUpperCase().replace(/[-–_/]/g, " ").replace(/\s+/g, " ").trim();
  const robotics = text.match(/\bROBOTICS\b.*?\b(1ST|2ND|3RD|FIRST|SECOND|THIRD|[123])\b/);
  if (robotics) {
    const word = robotics[1];
    const year = ({ "1ST": 1, "2ND": 2, "3RD": 3, FIRST: 1, SECOND: 2, THIRD: 3, "1": 1, "2": 2, "3": 3 } as Record<string, number>)[word] || 1;
    return TEMPLATES.find(template => template.key === `robotics-${year}`) || TEMPLATES[0];
  }
  const semester = text.match(/\b(?:SEM|SEMESTER|SM)\s*(VI|IV|III|II|V|I|[1-6])\b/);
  if (semester) {
    const raw = semester[1];
    const number = /^\d$/.test(raw) ? Number(raw) : romanNumbers[raw] || 0;
    const template = TEMPLATES.find(item => item.key === `cfk-sm-${number}`);
    if (template) return template;
  }
  if (/\bSC\s*I\b|\bSCHOOL(?:\s+COURSE)?\b/.test(text)) return TEMPLATES.find(template => template.key === "school-course")!;
  return TEMPLATES[0];
}

export function layoutFromTemplate(template: TemplateInfo) {
  return /diploma/i.test(template.filename) ? "diploma" : "cfk";
}

export function accentFor(template: TemplateInfo) {
  return ACCENTS[template.filename] || "#EC3237";
}

export function deriveSession(admissionDate?: string | null) {
  if (!admissionDate) return "";
  const date = new Date(admissionDate);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  return date.getMonth() + 1 >= 4 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

export function formatDateDMY(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return `${String(date.getDate()).padStart(2, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${date.getFullYear()}`;
}

export function titleCase(value?: string) {
  return String(value || "").toLowerCase().replace(/\b[a-z]/g, char => char.toUpperCase()).replace(/\s+/g, " ").trim();
}

export function safeName(value?: string) {
  return String(value || "STUDENT").trim().replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "") || "STUDENT";
}

export function serialOf(value?: string | null) {
  const match = String(value || "").match(/(\d{1,6})$/);
  return match ? Number(match[1]) : 0;
}

export function diplomaCardNumber(value?: string | null) {
  const number = String(value || "").trim();
  if (!number) return "ISL-001/PENDING";
  if (/^ISL-001\//i.test(number)) return number.toUpperCase();
  const serial = serialOf(number);
  return serial ? `ISL-001/${String(serial).padStart(4, "0")}` : "ISL-001/PENDING";
}

export function cfkCardNumber(value?: string | null) {
  return String(value || "").trim() || "Not Issued Yet";
}

export function courseDisplayName(student: IdCardStudent) {
  const code = String(student.courseCode || student.regnNo || "").toUpperCase();
  const course = String(student.course || "");
  const upper = course.toUpperCase();
  const rules: Array<[RegExp, string]> = [
    [/^DOM\b/, "Diploma in Office Management"],
    [/^DCST\b/, "Diploma in Computer Science & Technology"],
    [/^DCAP\b/, "Diploma in Computer Accounts Professional"],
    [/^DCA\b/, "Diploma in Computer Application"],
    [/^ADCA\b/, "Advanced Diploma in Computer Application"],
    [/^DWPD\b/, "Diploma in Web Page Designing"],
    [/^DHNT\b/, "Diploma in Hardware Networking Technology"],
    [/^CDTP\b/, "Certificate in Desktop Publishing"],
    [/^CFA\b/, "Certificate in Financial Accounting"],
    [/^CDEO\b/, "Certificate in Data Entry & Office Management"],
    [/^CCA\b/, "Certificate in Computer Application"],
    [/^CCC\b/, "Certificate in Computer Concepts"],
    [/^CAO\b/, "Certificate in Office Automation"]
  ];
  for (const [pattern, label] of rules) if (pattern.test(code) || pattern.test(upper)) return label;
  return course || code || "Course not assigned";
}

function addressParts(student: IdCardStudent) {
  const parts = String(student.address || "").split(",").map(part => part.trim()).filter(Boolean);
  return {
    village: student.wardVillage || parts[0] || "",
    postOffice: student.postOffice || parts[1] || "",
    policeStation: student.policeStation || parts[2] || "",
    district: student.district || parts[3] || ""
  };
}

function templateUrl(template: TemplateInfo) {
  return `/api/icard-templates/${encodeURIComponent(template.filename)}`;
}

export function photoProxyUrl(student: IdCardStudent) {
  const url = String(student.photoUrl || "").trim();
  const local = `/api/students/photo/${encodeURIComponent(student.regnNo || student.registration || student.id)}`;
  if (!url) return local;
  if (url.startsWith("/")) return url;
  if (/^https?:\/\//i.test(url)) return `/api/icard-photo?url=${encodeURIComponent(url)}`;
  return local;
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load image: ${src}`));
    image.src = src;
  });
}

function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, width, height, radius);
    return;
  }
  const r = Math.min(radius, width / 2, height / 2);
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawFitted(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, weight: string, font: string, color: string, maxWidth: number, minSize: number, align: CanvasTextAlign = "left") {
  let current = size;
  const value = String(text || "");
  ctx.font = `${weight} ${current}px ${font}`;
  while (current > minSize && ctx.measureText(value).width > maxWidth) {
    current -= Math.max(0.5, (size - minSize) / 24);
    ctx.font = `${weight} ${current}px ${font}`;
  }
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(value, x, y, maxWidth);
}

function drawDiploma(ctx: CanvasRenderingContext2D, width: number, height: number, student: IdCardStudent, photo: HTMLImageElement | null) {
  const x = width * 0.3307;
  const y = height * 0.3337;
  const boxWidth = width * 0.3401;
  const boxHeight = height * 0.2629;
  ctx.save();
  roundedRectPath(ctx, x, y, boxWidth, boxHeight, width * 0.0125);
  ctx.clip();
  if (photo) {
    const scale = Math.max(boxWidth / photo.naturalWidth, boxHeight / photo.naturalHeight);
    const drawWidth = photo.naturalWidth * scale;
    const drawHeight = photo.naturalHeight * scale;
    const drawX = x + (boxWidth - drawWidth) / 2;
    const desiredY = y + (boxHeight - drawHeight) * 0.15;
    const drawY = Math.min(y, Math.max(y + boxHeight - drawHeight, desiredY));
    ctx.drawImage(photo, drawX, drawY, drawWidth, drawHeight);
  } else {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(x, y, boxWidth, boxHeight);
  }
  ctx.restore();

  const parts = addressParts(student);
  const addressOne = parts.village ? `VILL. ${parts.village},` : "";
  const addressTwo = parts.postOffice || parts.policeStation ? `P.O. ${parts.postOffice}, P.S. ${parts.policeStation},` : "";
  let addressThree = parts.district ? `DIST. ${parts.district}` : "";
  if (addressThree && !/\bW\.?B\.?\b/i.test(addressThree)) addressThree += ", W.B.";
  const rightWidth = width * 0.65;
  const topWidth = width * 0.3;

  drawFitted(ctx, "RCLD/ISL-001/", width * 0.2030, height * 0.0757, width * 0.038, "700", DIPLOMA_FONT, "#1C1E21", topWidth, width * 0.028, "center");
  drawFitted(ctx, String(student.regnNo || student.registration || "").toUpperCase(), width * 0.2030, height * 0.1145, width * 0.056, "700", DIPLOMA_FONT, "#1E1E20", topWidth, width * 0.038, "center");
  drawFitted(ctx, student.session || deriveSession(student.admissionDate), width * 0.8237, height * 0.0767, width * 0.049, "700", DIPLOMA_FONT, "#D93A3E", topWidth, width * 0.034, "center");
  drawFitted(ctx, diplomaCardNumber(student.idCardNumber), width * 0.8237, height * 0.1444, width * 0.041, "700", DIPLOMA_FONT, "#1E1E1F", topWidth, width * 0.03, "center");

  drawFitted(ctx, String(student.name || "").toUpperCase(), width * 0.3075, height * 0.6394, width * 0.046, "700", DIPLOMA_FONT, "#191D20", rightWidth, width * 0.032);
  drawFitted(ctx, String(student.fatherName || "").toUpperCase(), width * 0.3075, height * 0.6743, width * 0.038, "600", DIPLOMA_FONT, "#171D22", rightWidth, width * 0.027);
  drawFitted(ctx, addressOne.toUpperCase(), width * 0.3075, height * 0.7052, width * 0.035, "600", DIPLOMA_FONT, "#171D22", rightWidth, width * 0.025);
  drawFitted(ctx, addressTwo.toUpperCase(), width * 0.3075, height * 0.7331, width * 0.035, "600", DIPLOMA_FONT, "#171D22", rightWidth, width * 0.025);
  drawFitted(ctx, addressThree.toUpperCase(), width * 0.3075, height * 0.7610, width * 0.035, "600", DIPLOMA_FONT, "#171D22", rightWidth, width * 0.025);
  drawFitted(ctx, courseDisplayName(student), width * 0.3075, height * 0.7978, width * 0.039, "700", DIPLOMA_FONT, "#191C20", rightWidth, width * 0.028);
  drawFitted(ctx, formatDateDMY(student.admissionDate), width * 0.3075, height * 0.8357, width * 0.037, "700", DIPLOMA_FONT, "#191D21", rightWidth, width * 0.027);
}

function drawCfk(ctx: CanvasRenderingContext2D, width: number, height: number, student: IdCardStudent, photo: HTMLImageElement | null, template: TemplateInfo) {
  const centerX = width * 0.5;
  const centerY = height * 0.3274;
  const radius = width * 0.1987;
  if (photo) {
    const diameter = radius * 2;
    const scale = Math.max(diameter / photo.naturalWidth, diameter / photo.naturalHeight);
    const drawWidth = photo.naturalWidth * scale;
    const drawHeight = photo.naturalHeight * scale;
    ctx.save();
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(photo, centerX - drawWidth / 2, centerY - diameter / 2, drawWidth, drawHeight);
    ctx.restore();
  }

  const words = String(student.name || "").trim().split(/\s+/).filter(Boolean);
  const lastText = words.pop() || "";
  const firstText = words.join(" ");
  let size = width * 0.078;
  const minSize = width * 0.056;
  const prefix = firstText ? `${firstText} ` : "";
  ctx.font = `700 ${size}px ${CFK_FONT}`;
  while (size > minSize && ctx.measureText(`${prefix}${lastText}`).width > width * 0.92) {
    size -= Math.max(0.5, (width * 0.022) / 20);
    ctx.font = `700 ${size}px ${CFK_FONT}`;
  }
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  const prefixWidth = ctx.measureText(prefix).width;
  const nameWidth = prefixWidth + ctx.measureText(lastText).width;
  const startX = width / 2 - nameWidth / 2;
  const baseline = height * 0.538;
  ctx.fillStyle = "#3B4248";
  ctx.fillText(prefix, startX, baseline);
  ctx.fillStyle = accentFor(template);
  ctx.fillText(lastText, startX + prefixWidth, baseline);

  const parts = addressParts(student);
  const left = width * 0.4664;
  const maxWidth = width * 0.5;
  const lineSize = width * 0.035;
  const accent = "#2B2F33";
  const regnNo = String(student.regnNo || student.registration || "").toUpperCase();
  let prefixSize = width * 0.035;
  let regnSize = width * 0.039;
  ctx.font = `600 ${prefixSize}px ${CFK_FONT}`;
  let prefixWidthSized = ctx.measureText("RCLD/ISL-001/").width;
  ctx.font = `700 ${regnSize}px ${CFK_FONT}`;
  while (prefixWidthSized + ctx.measureText(regnNo).width > maxWidth && regnSize > width * 0.03) {
    prefixSize -= 0.5;
    regnSize -= 0.5;
    ctx.font = `600 ${prefixSize}px ${CFK_FONT}`;
    prefixWidthSized = ctx.measureText("RCLD/ISL-001/").width;
    ctx.font = `700 ${regnSize}px ${CFK_FONT}`;
  }
  ctx.fillStyle = accent;
  ctx.font = `600 ${prefixSize}px ${CFK_FONT}`;
  ctx.textAlign = "left";
  ctx.fillText("RCLD/ISL-001/", left, height * 0.661);
  ctx.font = `700 ${regnSize}px ${CFK_FONT}`;
  ctx.fillText(regnNo, left + prefixWidthSized, height * 0.661);

  drawFitted(ctx, cfkCardNumber(student.idCardNumber), left, height * 0.633, lineSize, "400", CFK_FONT, accent, maxWidth, width * 0.026);
  drawFitted(ctx, formatDateDMY(student.admissionDate), left, height * 0.689, lineSize, "400", CFK_FONT, accent, maxWidth, width * 0.026);
  drawFitted(ctx, String(student.fatherName || "").toUpperCase(), left, height * 0.717, lineSize, "400", CFK_FONT, accent, maxWidth, width * 0.026);
  drawFitted(ctx, parts.village ? `${titleCase(parts.village)},` : "", left, height * 0.745, lineSize, "400", CFK_FONT, accent, maxWidth, width * 0.026);
  drawFitted(ctx, parts.postOffice || parts.policeStation ? `P.O. ${titleCase(parts.postOffice)}, P.S. ${titleCase(parts.policeStation)}` : "", left, height * 0.773, lineSize, "400", CFK_FONT, accent, maxWidth, width * 0.026);
  drawFitted(ctx, parts.district ? `Dist. ${titleCase(parts.district)}` : "", left, height * 0.801, lineSize, "400", CFK_FONT, accent, maxWidth, width * 0.026);
}

export async function renderIdCard(canvas: HTMLCanvasElement, student: IdCardStudent, template: TemplateInfo) {
  const width = template.width * 2;
  const height = template.height * 2;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");
  const background = await loadImage(templateUrl(template));
  ctx.drawImage(background, 0, 0, width, height);
  let photo: HTMLImageElement | null = null;
  try { photo = await loadImage(photoProxyUrl(student)); } catch { photo = null; }
  if (layoutFromTemplate(template) === "diploma") drawDiploma(ctx, width, height, student, photo);
  else drawCfk(ctx, width, height, student, photo, template);
  return canvas;
}

export function downloadCanvas(canvas: HTMLCanvasElement, filename: string) {
  canvas.toBlob(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, "image/jpeg", 0.96);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] || char));
}

export function openPrintView(canvas: HTMLCanvasElement, student: IdCardStudent, template: TemplateInfo) {
  const data = canvas.toDataURL("image/jpeg", 0.96);
  const win = window.open("", "_blank", "width=460,height=760");
  if (!win) return false;
  const label = template.category === "Diploma" ? "Diploma ID Card" : "Coding for Kids ID Card";
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>${escapeHtml(label)} — ${escapeHtml(student.name)}</title><style>@page{size:54mm 85.6mm;margin:0}html,body{margin:0;padding:0;background:#fff}.card-page{width:54mm;height:85.6mm;page-break-after:always;overflow:hidden;display:block}.card-page img{display:block;width:54mm;height:85.6mm}@media screen{body{background:#e8edf4;padding:24px}.card-page{margin:0 auto 24px;background:#fff;box-shadow:0 8px 30px rgba(16,29,54,.18)}}</style></head><body><div class="card-page"><img src="${data}" alt="${escapeHtml(student.name)}"/></div><script>window.addEventListener('load',function(){setTimeout(function(){window.focus();window.print()},250)});</script></body></html>`);
  win.document.close();
  return true;
}
