import { resolveRouteFromText } from "./routes-catalog";
import { normalizeForMatch, scoreOptionMatch } from "./normalizer";
import type { PageContextSnapshot, VoiceAction } from "./types";

type LocalResult = { spokenReply: string; actions: VoiceAction[]; source: "local-fallback" };

function norm(s: string) { return normalizeForMatch(s); }

function findField(context: PageContextSnapshot, hint: string) {
  let best: { id: string; label: string; score: number; type: string } | null = null;
  for (const f of context.fields) {
    const score = Math.max(
      scoreOptionMatch(hint, f.label),
      scoreOptionMatch(hint, f.name || ""),
      scoreOptionMatch(hint, f.placeholder || ""),
      scoreOptionMatch(hint, `${f.label} ${f.name}`),
    );
    if (!best || score > best.score) best = { id: f.voiceId, label: f.label, score, type: f.type };
  }
  return best && best.score >= 260 ? best : null;
}

function findButton(context: PageContextSnapshot, hint: string) {
  let best: { id: string; text: string; score: number; dangerous: boolean } | null = null;
  for (const b of context.actions) {
    const score = scoreOptionMatch(hint, b.text);
    if (!best || score > best.score) best = { id: b.voiceId, text: b.text, score, dangerous: b.isDestructiveOrSubmit };
  }
  return best && best.score >= 280 ? best : null;
}

export function localFallbackInterpret(transcript: string, context: PageContextSnapshot): LocalResult | null {
  const raw = transcript.trim();
  const lower = raw.toLowerCase().trim();
  if (!lower) return null;

  if (/\b(close assistant|close voice|shut down|shutdown|exit|goodbye|bye|band karo)\b/.test(lower)) {
    return { spokenReply: "Goodbye Master.", actions: [{ type: "end_session" }], source: "local-fallback" };
  }
  if (/\b(scroll down)\b/.test(lower)) return { spokenReply: "Scrolling down.", actions: [{ type: "scroll", direction: "down" }], source: "local-fallback" };
  if (/\b(scroll up)\b/.test(lower)) return { spokenReply: "Scrolling up.", actions: [{ type: "scroll", direction: "up" }], source: "local-fallback" };
  if (/\b(go back|back)\b/.test(lower)) return { spokenReply: "Going back.", actions: [{ type: "go_back" }], source: "local-fallback" };

  const navMatch = lower.match(/\b(open|go to|show|take me to|navigate to)\b\s+(.+)/i);
  if (navMatch) {
    const target = navMatch[2].trim();
    const route = resolveRouteFromText(target) || resolveRouteFromText(raw);
    const extra = /\b(and|then|set|fill|type|select|click|submit|save|delete|search)\b/i.test(lower);
    if (route && !extra) return { spokenReply: `Opening ${target}.`, actions: [{ type: "navigate", path: route, label: target }], source: "local-fallback" };
  }

  // enable/disable/check/uncheck checkbox
  const checkMatch = raw.match(/^(enable|check|tick|mark|disable|uncheck|untick|unmark)\s+(.+)$/i);
  if (checkMatch) {
    const want = /^(enable|check|tick|mark)$/i.test(checkMatch[1]);
    const hint = checkMatch[2].trim();
    const field = findField(context, hint);
    if (field) {
      return { spokenReply: `${want ? "Enabled" : "Disabled"} ${field.label}.`, actions: [{ type: "set_checked", targetId: field.id, fieldHint: field.label, checked: want }], source: "local-fallback" };
    }
  }

  // click/press button
  const clickMatch = raw.match(/^(click|press|tap|hit|open)\s+(.+)$/i);
  if (clickMatch) {
    const hint = clickMatch[2].trim();
    const btn = findButton(context, hint);
    if (btn) {
      const action: VoiceAction = { type: "click_element", targetId: btn.id, elementHint: btn.text };
      if (btn.dangerous) {
        return { spokenReply: `Should I click ${btn.text}? Say Yes to confirm or No to cancel.`, actions: [action], source: "local-fallback" };
      }
      return { spokenReply: `Clicking ${btn.text}.`, actions: [action], source: "local-fallback" };
    }
  }

  // search
  const searchMatch = raw.match(/^(search|find|filter)\s+(.+)$/i);
  if (searchMatch) {
    return { spokenReply: `Searching for ${searchMatch[2].trim()}.`, actions: [{ type: "search", targetId: "", query: searchMatch[2].trim() }], source: "local-fallback" };
  }

  // field value: split by first separator " to " / ":" / " is " / space-based heuristic
  // Prefer "field value" where field matches a known label.
  const candidates: Array<{ hint: string; value: string }> = [];
  const sep = raw.match(/^(.+?)\s+(?:to|is|=|:)\s+(.+)$/i);
  if (sep) candidates.push({ hint: sep[1].trim(), value: sep[2].trim() });

  // try best prefix match against visible fields
  let bestPrefix: { field: NonNullable<ReturnType<typeof findField>>; value: string; score: number } | null = null;
  for (const f of context.fields) {
    const label = f.label;
    const lnorm = norm(label);
    const tnorm = norm(raw);
    if (lnorm && tnorm.startsWith(lnorm + " ")) {
      const value = raw.slice(label.length).trim().replace(/^[:=-]\s*/, "");
      if (value) {
        const score = lnorm.length + 500;
        if (!bestPrefix || score > bestPrefix.score) bestPrefix = { field: { id: f.voiceId, label: f.label, score, type: f.type }, value, score };
      }
    }
  }
  // token-based fallback: first 1-4 words as hint
  if (!bestPrefix) {
    const words = raw.split(/\s+/);
    for (let i = Math.min(4, words.length - 1); i >= 1; i--) {
      const hint = words.slice(0, i).join(" ");
      const value = words.slice(i).join(" ").trim();
      if (!value) continue;
      const field = findField(context, hint);
      if (field && (!bestPrefix || field.score > bestPrefix.score)) bestPrefix = { field, value, score: field.score };
    }
  }

  if (bestPrefix) {
    const f = bestPrefix.field;
    const value = bestPrefix.value;
    if (f.type === "select" || f.type === "combobox") {
      return { spokenReply: `${f.label} set to ${value}.`, actions: [{ type: "select_option", targetId: f.id, fieldHint: f.label, optionQuery: value }], source: "local-fallback" };
    }
    if (f.type === "radio-group") {
      return { spokenReply: `${f.label} set to ${value}.`, actions: [{ type: "set_radio", targetId: f.id, fieldHint: f.label, optionQuery: value }], source: "local-fallback" };
    }
    if (f.type === "checkbox") {
      const checked = /^(yes|true|on|checked|enable|1)$/i.test(value);
      return { spokenReply: `${checked ? "Checked" : "Unchecked"} ${f.label}.`, actions: [{ type: "set_checked", targetId: f.id, fieldHint: f.label, checked }], source: "local-fallback" };
    }
    return { spokenReply: `${f.label} set to ${value}.`, actions: [{ type: "fill_field", targetId: f.id, fieldHint: f.label, value }], source: "local-fallback" };
  }

  // fallback generic: "value into field" pattern
  const intoMatch = raw.match(/^(.+?)\s+(?:into|in)\s+(.+)$/i);
  if (intoMatch) {
    const value = intoMatch[1].trim();
    const hint = intoMatch[2].trim();
    const field = findField(context, hint);
    if (field) return { spokenReply: `${field.label} set to ${value}.`, actions: [{ type: "fill_field", targetId: field.id, fieldHint: field.label, value }], source: "local-fallback" };
  }

  return null;
}
