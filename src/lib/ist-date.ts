export const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const IST_TIME_ZONE = "Asia/Kolkata";

const pad = (value: number) => String(value).padStart(2, "0");
const dateKeyFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function keyFromDate(date: Date): string {
  const parts = dateKeyFormatter.formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function keyFromParts(year: number, month: number, day: number): string {
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return "";
  if (month < 1 || month > 12 || day < 1 || day > 31) return "";
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "";
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function isIstDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  return keyFromParts(year, month, day) === value;
}

export function istDateKey(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "string") {
    const text = value.trim();
    if (!text) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return isIstDateKey(text) ? text : "";
    const dmy = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/);
    if (dmy) {
      const first = Number(dmy[1]);
      const second = Number(dmy[2]);
      const third = Number(dmy[3]);
      if (first > 31) {
        const year = first < 100 ? 2000 + first : first;
        return keyFromParts(year, second, third);
      }
      const year = dmy[3].length === 2 ? 2000 + third : third;
      return keyFromParts(year, second, first);
    }
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? "" : keyFromDate(parsed);
  }
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : keyFromDate(value);
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value > 20000 && value < 80000) return excelSerialToDateKey(value);
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? "" : keyFromDate(parsed);
  }
  return "";
}

export function excelSerialToDateKey(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

export function dateKeyToUtcNoon(value: unknown): Date | null {
  const key = istDateKey(value);
  if (!key) return null;
  const date = new Date(`${key}T12:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function startOfIstDay(value: unknown): Date | null {
  const key = istDateKey(value);
  if (!key) return null;
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) - IST_OFFSET_MS);
}

export function endOfIstDayExclusive(value: unknown): Date | null {
  const start = startOfIstDay(value);
  return start ? new Date(start.getTime() + 86400000) : null;
}

export function startOfIstMonth(value: unknown): Date | null {
  const key = typeof value === "string" ? value.trim() : "";
  const match = key.match(/^(\d{4})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return new Date(Date.UTC(year, month - 1, 1) - IST_OFFSET_MS);
}

export function endOfIstMonthExclusive(value: unknown): Date | null {
  const start = startOfIstMonth(value);
  if (!start) return null;
  const key = typeof value === "string" ? value.trim() : "";
  const [year, month] = key.split("-").map(Number);
  return new Date(Date.UTC(month === 12 ? year + 1 : year, month === 12 ? 0 : month, 1) - IST_OFFSET_MS);
}

export function startOfIstYear(value: unknown): Date | null {
  const year = typeof value === "string" ? Number(value.trim()) : Number(value);
  if (!Number.isInteger(year) || year < 1900 || year > 2200) return null;
  return new Date(Date.UTC(year, 0, 1) - IST_OFFSET_MS);
}

export function endOfIstYearExclusive(value: unknown): Date | null {
  const start = startOfIstYear(value);
  const year = typeof value === "string" ? Number(value.trim()) : Number(value);
  return start ? new Date(Date.UTC(year + 1, 0, 1) - IST_OFFSET_MS) : null;
}

export function financialYearForIstDate(value: unknown): string {
  const key = istDateKey(value);
  if (!key) return "";
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  const start = month >= 4 ? year : year - 1;
  return `${start}-${start + 1}`;
}


export function todayIstDate(now = new Date()): string {
  return istDateKey(now) || new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function nowIstIso(now = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().replace("Z", "+05:30");
}
