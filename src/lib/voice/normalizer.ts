import { istDateKey } from "@/lib/ist-date";

const SMALL_NUMBERS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

export function normalizeSpaces(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeTranscript(text: string): string {
  return normalizeSpaces(
    text
      .toLowerCase()
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/\b(dash|hyphen|minus)\b/g, "-")
      .replace(/\s*-\s*/g, "-")
  );
}

function wordsToNumber(text: string): string | null {
  const parts = normalizeTranscript(text).replace(/[^a-z\s-]/g, " ").split(/\s+/).filter(Boolean);
  if (!parts.length || !parts.every((p) => p in SMALL_NUMBERS || p === "hundred" || p === "thousand")) return null;
  let total = 0;
  let current = 0;
  for (const p of parts) {
    if (p === "hundred") current = (current || 1) * 100;
    else if (p === "thousand") { total += (current || 1) * 1000; current = 0; }
    else current += SMALL_NUMBERS[p];
  }
  const n = total + current;
  return Number.isFinite(n) ? String(n) : null;
}

export function normalizePhoneLike(value: string): string {
  const digitWords = normalizeTranscript(value)
    .replace(/\bzero\b/g, "0").replace(/\bone\b/g, "1").replace(/\btwo\b/g, "2")
    .replace(/\bthree\b/g, "3").replace(/\bfour\b/g, "4").replace(/\bfive\b/g, "5")
    .replace(/\bsix\b/g, "6").replace(/\bseven\b/g, "7").replace(/\beight\b/g, "8")
    .replace(/\bnine\b/g, "9");
  const digits = digitWords.replace(/\D+/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  return digits;
}

export function normalizeEmailLike(value: string): string {
  return normalizeTranscript(value)
    .replace(/\s*(at the rate|at)\s*/g, "@")
    .replace(/\s*(dot)\s*/g, ".")
    .replace(/\s+/g, "")
    .toLowerCase();
}

export function normalizeCodeLike(value: string): string {
  const raw = value
    .trim()
    .replace(/[“”"']/g, "")
    .replace(/\b(dash|hyphen)\b/gi, "-")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  // common pattern: AEC 1045 -> AEC-1045, RCLD ISL 001 -> keep as spaced code unless digits follow letters
  const m = raw.match(/^([A-Za-z]{2,}(?:\s*[-/]\s*[A-Za-z]{2,})*)\s*[- ]?\s*(\d{2,})$/);
  if (m) return `${m[1].replace(/\s+/g, "").toUpperCase()}-${m[2]}`;
  const m2 = raw.match(/^([A-Za-z]{2,}\s*\/\s*[A-Za-z]{2,})\s*-?\s*(\d{2,})$/i);
  if (m2) return `${m2[1].replace(/\s+/g, "").toUpperCase()}-${m2[2]}`;
  return raw.toUpperCase().replace(/\s+/g, " ").trim();
}

export function normalizeDateLike(value: string): string | null {
  const v = normalizeSpaces(value).toLowerCase();
  if (!v) return null;
  if (v === "today") return istDateKey(new Date());
  if (v === "yesterday") {
    const d = new Date(); d.setDate(d.getDate() - 1); return istDateKey(d);
  }
  if (v === "tomorrow") {
    const d = new Date(); d.setDate(d.getDate() + 1); return istDateKey(d);
  }
  // ISO or HTML date
  const iso = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const dmy = v.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (dmy) {
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  // "15 december 2026" / "december 15 2026"
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime()) && /\d{4}/.test(value)) {
    // interpret as IST calendar date by using components from parsed local; safe enough for explicit spoken dates
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const d = String(parsed.getDate()).padStart(2, "0");
    if (y > 1900 && y < 2200) return `${y}-${m}-${d}`;
  }
  return null;
}

export function normalizeNumberLike(value: string): string {
  const trimmed = normalizeSpaces(value);
  const stripped = trimmed.replace(/₹|rs\.?|rupees?|inr/gi, "").replace(/,/g, "").trim();
  if (/^-?\d+(\.\d+)?$/.test(stripped)) return stripped;
  const wordNum = wordsToNumber(stripped);
  if (wordNum) return wordNum;
  const digits = stripped.replace(/[^\d.-]/g, "");
  return digits || trimmed;
}

export function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function scoreOptionMatch(query: string, candidate: string): number {
  const q = normalizeForMatch(query);
  const c = normalizeForMatch(candidate);
  if (!q || !c) return 0;
  if (q === c) return 1000;
  if (c === q.replace(/\s+/g, "")) return 950;
  // code/prefix exact token
  const qTokens = q.split(" ").filter(Boolean);
  const cTokens = c.split(" ").filter(Boolean);
  if (qTokens.length === 1 && cTokens[0] === qTokens[0]) return 900; // "dom" matches "dom diploma..."
  if (c.startsWith(q)) return 850;
  if (c.includes(` ${q} `) || c.startsWith(`${q} `) || c.endsWith(` ${q}`)) return 800;
  if (c.includes(q)) return 700 - Math.min(200, c.length - q.length);
  // token overlap
  const cSet = new Set(cTokens);
  const overlap = qTokens.filter((t) => cSet.has(t)).length;
  if (overlap > 0) return 400 + overlap * 50 - Math.max(0, cTokens.length - overlap);
  // alphanumeric compact contains
  const qCompact = q.replace(/\s+/g, "");
  const cCompact = c.replace(/\s+/g, "");
  if (qCompact && cCompact.includes(qCompact)) return 350;
  return 0;
}

export function pickBestOption<T extends { value: string; text: string }>(query: string, options: T[]): T | null {
  let best: T | null = null;
  let bestScore = 0;
  for (const opt of options) {
    const score = Math.max(scoreOptionMatch(query, opt.text), scoreOptionMatch(query, opt.value) - 25);
    if (score > bestScore) { best = opt; bestScore = score; }
  }
  return bestScore >= 300 ? best : null;
}

export function normalizeFieldValue(value: string, field: { label: string; name?: string; placeholder?: string; type?: string; tag?: string }): string {
  const label = `${field.label} ${field.name || ""} ${field.placeholder || ""}`.toLowerCase();
  const type = (field.type || "").toLowerCase();
  if (type === "date") return normalizeDateLike(value) || value.trim();
  if (type === "email" || label.includes("email")) return normalizeEmailLike(value);
  if (type === "tel" || label.includes("mobile") || label.includes("phone") || label.includes("whatsapp") || label.includes("contact")) {
    const phone = normalizePhoneLike(value);
    return phone.length >= 8 ? phone : value.trim();
  }
  if (label.includes("aadhaar") || label.includes("aadhar")) return normalizePhoneLike(value) || value.replace(/\s+/g, " ").trim();
  if (type === "number" || label.includes("amount") || label.includes("fee") || label.includes("mr no") || label.includes("roll")) return normalizeNumberLike(value);
  if (label.includes("registration") || label.includes("regn") || label.includes("student code") || label.includes("st_code") || label.includes("st code") || label.includes("aec") || label.includes("enrollment")) {
    const code = normalizeCodeLike(value);
    return code || value.trim();
  }
  if (label.includes("course") && value.trim().length <= 20) {
    // keep short course codes uppercase; long names keep as-is
    const compact = value.trim();
    if (/^[a-z0-9 ._-]+$/i.test(compact) && compact.length <= 12) return compact.toUpperCase().replace(/\s+/g, " ").trim();
  }
  return value.replace(/\s+/g, " ").trim();
}
