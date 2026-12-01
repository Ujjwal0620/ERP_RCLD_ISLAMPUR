import { normalizeStCode } from "@/lib/import/canonical";

function candidates(digits: string): string[] {
  const normalized = digits.replace(/^0+(?=\d)/, "");
  return [...new Set([digits, normalized])];
}

export function extractStCodeFromFilename(filename: string, knownCodes?: Set<string>): string | null {
  const base = String(filename ?? "").replace(/\.[^.]+$/, "").trim();
  if (!base) return null;
  const prefixed = base.match(/^(?:ST|STD|STUDENT|REG|REGN|ID)[ _-]*(\d+)$/i);
  if (prefixed) {
    for (const candidate of candidates(prefixed[1])) if (!knownCodes || knownCodes.has(candidate)) return candidate;
  }
  const exact = normalizeStCode(base);
  if (exact && /^\d+$/.test(base) && (!knownCodes || knownCodes.has(exact))) return exact;

  const patterns = [
    /(?:^|[_\s-])(?:ST|STD|STUDENT|REG|REGN|ID)?[_\s-]*(\d{2,})$/i,
    /(\d{2,})$/
  ];
  for (const pattern of patterns) {
    const match = base.match(pattern);
    if (match) {
      for (const candidate of candidates(match[1])) {
        if (!knownCodes || knownCodes.has(candidate)) return candidate;
      }
      if (!knownCodes) return candidates(match[1])[0];
    }
  }
  return null;
}
