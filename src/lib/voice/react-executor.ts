import { getElementByVoiceId, capturePageContext } from "./dom-scanner";
import { normalizeFieldValue, pickBestOption, scoreOptionMatch } from "./normalizer";
import type { PageContextSnapshot, VoiceAction } from "./types";

export type ExecResult = { ok: boolean; message: string; didNavigate?: boolean };

function sleep(ms: number) { return new Promise((r) => setTimeout(r, ms)); }
function cleanText(v: string | null | undefined): string { return (v || "").replace(/\s+/g, " ").trim(); }

export function flashElement(el: HTMLElement) {
  el.classList.remove("voice-highlight-pulse");
  void el.offsetWidth;
  el.classList.add("voice-highlight-pulse");
  window.setTimeout(() => el.classList.remove("voice-highlight-pulse"), 1400);
}

function focusAndScroll(el: HTMLElement) {
  try { el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" }); } catch { /* ignore */ }
  try { (el as HTMLInputElement).focus({ preventScroll: true }); } catch { /* ignore */ }
}

function isVisibleSimple(el: HTMLElement): boolean {
  if (el.closest('[data-voice-ui="true"]')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

export function setReactControlledValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement
    ? window.HTMLTextAreaElement.prototype
    : el instanceof HTMLSelectElement
      ? window.HTMLSelectElement.prototype
      : window.HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  const setter = descriptor?.set;
  const prev = el.value;
  if (setter) setter.call(el, value);
  else (el as unknown as { value: string }).value = value;
  const tracker = (el as unknown as { _valueTracker?: { setValue: (v: string) => void } })._valueTracker;
  if (tracker) tracker.setValue(prev === value ? "__voice_force__" : prev);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.dispatchEvent(new Event("blur", { bubbles: true }));
}

function setNativeChecked(el: HTMLInputElement, checked: boolean) {
  const proto = window.HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "checked");
  const setter = descriptor?.set;
  const prev = el.checked;
  if (setter) setter.call(el, checked);
  else el.checked = checked;
  const tracker = (el as unknown as { _valueTracker?: { setValue: (v: string) => void } })._valueTracker;
  if (tracker) tracker.setValue(prev === checked ? "__voice_force__" : String(prev));
  el.dispatchEvent(new Event("click", { bubbles: true }));
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function isTextLike(el: HTMLElement): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLTextAreaElement) return true;
  if (!(el instanceof HTMLInputElement)) return false;
  return !["checkbox", "radio", "file", "submit", "button", "reset", "hidden", "range", "color"].includes((el.type || "").toLowerCase());
}

function labelForElement(el: HTMLElement): string {
  const aria = cleanText(el.getAttribute("aria-label"));
  if (aria) return aria;
  if (el.id) {
    const lab = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    const t = cleanText(lab?.textContent);
    if (t) return t;
  }
  const wrap = el.closest("label");
  if (wrap) {
    const clone = wrap.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("input,select,textarea").forEach((n) => n.remove());
    const t = cleanText(clone.textContent);
    if (t) return t;
  }
  return cleanText((el as HTMLInputElement).placeholder) || cleanText((el as HTMLInputElement).name) || cleanText(el.id) || "field";
}

const FIELD_SYNONYMS: Array<[RegExp, RegExp]> = [
  [/\b(registration|regn?|reg no|student code|st code|roll no|enrollment)\b/i, /\b(registration|regn?|reg no|student code|st code|roll|enrollment|aec)\b/i],
  [/\b(mobile|phone|contact|whatsapp|cell)\b/i, /\b(mobile|phone|contact|whatsapp|cell)\b/i],
  [/\b(dob|date of birth|birth date|birthday)\b/i, /\b(dob|date of birth|birth)\b/i],
  [/\b(father|guardian|husband)\b/i, /\b(father|guardian|husband)\b/i],
  [/\b(mother)\b/i, /\b(mother)\b/i],
  [/\b(course)\b/i, /\b(course)\b/i],
  [/\b(batch)\b/i, /\b(batch)\b/i],
  [/\b(referral|reference|marketing|referred by|source)\b/i, /\b(referral|reference|marketing|referred|source)\b/i],
  [/\b(fee|fees|amount|payment)\b/i, /\b(fee|fees|amount|payment|total|paid|due)\b/i],
  [/\b(discount)\b/i, /\b(discount)\b/i],
  [/\b(address)\b/i, /\b(address|village|post|district|state|pin)\b/i],
  [/\b(name|student name|applicant)\b/i, /\b(name|applicant|student)\b/i],
  [/\b(gender|sex)\b/i, /\b(gender|sex)\b/i],
  [/\b(email)\b/i, /\b(email|e-mail)\b/i],
];

function hintScore(hint: string, candidate: string): number {
  let score = scoreOptionMatch(hint, candidate);
  for (const [hintRx, candRx] of FIELD_SYNONYMS) {
    if (hintRx.test(hint) && candRx.test(candidate)) score = Math.max(score, 760);
  }
  return score;
}

function findFieldByHint(hint: string, context: PageContextSnapshot): string | null {
  if (!hint) return null;
  let bestId: string | null = null;
  let bestScore = 0;
  for (const f of context.fields) {
    const score = Math.max(
      hintScore(hint, f.label),
      hintScore(hint, f.name || ""),
      hintScore(hint, f.placeholder || ""),
      hintScore(hint, `${f.label} ${f.placeholder}`),
      hintScore(hint, `${f.label} ${f.name}`),
    );
    if (score > bestScore) { bestScore = score; bestId = f.voiceId; }
  }
  return bestScore >= 260 ? bestId : null;
}

function findActionByHint(hint: string, context: PageContextSnapshot): string | null {
  if (!hint) return null;
  let bestId: string | null = null;
  let bestScore = 0;
  for (const a of context.actions) {
    const score = hintScore(hint, a.text);
    if (score > bestScore) { bestScore = score; bestId = a.voiceId; }
  }
  return bestScore >= 260 ? bestId : null;
}

function getSelectOptions(el: HTMLSelectElement) {
  return Array.from(el.options).map((o) => ({ value: o.value, text: cleanText(o.textContent), disabled: o.disabled }));
}

async function waitForSelectOptions(el: HTMLSelectElement, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const real = getSelectOptions(el).filter((o) => !o.disabled && (o.value || o.text));
    if (real.length > 1) return;
    // some selects have a real first option
    if (real.length === 1 && real[0].text && !/select|choose|--/i.test(real[0].text)) return;
    await sleep(150);
  }
}

function pickSelectOption(el: HTMLSelectElement, query: string) {
  const options = getSelectOptions(el).filter((o) => !o.disabled).map((o) => ({ value: o.value, text: o.text }));
  return pickBestOption(query, options);
}

async function tryClickMatchingOption(query: string): Promise<boolean> {
  const opts = Array.from(document.querySelectorAll<HTMLElement>("[role='option'], [role='listbox'] li, [role='menuitem'], [data-option], li"));
  let best: HTMLElement | null = null;
  let bestScore = 0;
  for (const opt of opts) {
    if (!isVisibleSimple(opt)) continue;
    const text = cleanText(opt.textContent);
    if (!text || text.length > 120) continue;
    const score = scoreOptionMatch(query, text);
    if (score > bestScore) { bestScore = score; best = opt; }
  }
  if (best && bestScore >= 280) { focusAndScroll(best); best.click(); return true; }
  return false;
}

async function waitFor<T>(fn: () => T | null, timeoutMs = 4000, intervalMs = 120): Promise<T | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const v = fn();
    if (v) return v;
    await sleep(intervalMs);
  }
  return null;
}

function resolveElement(action: VoiceAction, context: PageContextSnapshot): HTMLElement | null {
  void context;
  const targetId = "targetId" in action ? action.targetId : "";
  const hint = action.type === "click_element" ? action.elementHint : ("fieldHint" in action ? action.fieldHint : "");
  if (targetId) {
    const el = getElementByVoiceId(targetId);
    if (el) {
      if (!hint) return el;
      const label = labelForElement(el);
      const score = hintScore(hint, label);
      if (score >= 180 || hint.length < 2) return el;
      // stale id points to wrong element; fall through
    }
  }
  const fresh = capturePageContext(window.location.pathname);
  const id = action.type === "click_element" ? findActionByHint(hint || "", fresh) : findFieldByHint(hint || "", fresh);
  if (id) return getElementByVoiceId(id);
  // final fallback: search by label text directly
  if (hint) {
    const all = Array.from(document.querySelectorAll<HTMLElement>("input,select,textarea,button,a,[role='button']"));
    let best: HTMLElement | null = null;
    let bestScore = 0;
    for (const el of all) {
      if (!isVisibleSimple(el)) continue;
      const score = hintScore(hint, labelForElement(el));
      if (score > bestScore) { bestScore = score; best = el; }
    }
    if (best && bestScore >= 300) return best;
  }
  return null;
}

export async function executeAction(action: VoiceAction, context: PageContextSnapshot): Promise<ExecResult> {
  console.log("[Hey ERP] ⚡ Executing:", action);
  const result = await executeActionInner(action, context);
  if (result.ok) console.log("[Hey ERP] ✅ Executed:", { action, message: result.message });
  else console.warn("[Hey ERP] ❌ Failed:", { action, reason: result.message });
  return result;
}

async function executeActionInner(action: VoiceAction, context: PageContextSnapshot): Promise<ExecResult> {
  switch (action.type) {
    case "noop":
      return { ok: true, message: "No action." };

    case "scroll": {
      const dir = action.direction;
      if (dir === "top") window.scrollTo({ top: 0, behavior: "smooth" });
      else if (dir === "bottom") window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
      else window.scrollBy({ top: dir === "up" ? -700 : 700, behavior: "smooth" });
      return { ok: true, message: `Scrolled ${dir}.` };
    }

    case "go_back":
      window.history.back();
      return { ok: true, message: "Went back." };

    case "close_modal": {
      const modal = document.querySelector<HTMLElement>('[role="dialog"], [aria-modal="true"]');
      const root = modal || document;
      const closeBtn = Array.from(root.querySelectorAll<HTMLElement>("button, [role='button'], a")).find((b) => {
        if (!isVisibleSimple(b)) return false;
        const t = (b.getAttribute("aria-label") || b.textContent || "").toLowerCase().trim();
        return t === "close" || t === "cancel" || t === "dismiss" || t === "×" || t === "x" || b.getAttribute("aria-label")?.toLowerCase() === "close";
      });
      if (closeBtn) { focusAndScroll(closeBtn); closeBtn.click(); return { ok: true, message: "Closed dialog." }; }
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return { ok: true, message: "Tried to close dialog." };
    }

    case "clear_field": {
      const el = resolveElement(action, context);
      if (!el) return { ok: false, message: `I could not find the field "${action.fieldHint || "requested"}".` };
      if (isTextLike(el)) {
        focusAndScroll(el);
        setReactControlledValue(el, "");
        flashElement(el);
        return { ok: true, message: `${labelForElement(el)} cleared.` };
      }
      if (el instanceof HTMLSelectElement) {
        focusAndScroll(el);
        setReactControlledValue(el, "");
        flashElement(el);
        return { ok: true, message: `${labelForElement(el)} cleared.` };
      }
      return { ok: false, message: "That field cannot be cleared." };
    }

    case "set_checked": {
      let el = resolveElement(action, context);
      // If resolved element is a text/number input, look for a checkbox in same container (e.g. "Enable lab charge" mapped to amount field)
      if (el && !(el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio"))) {
        const container = el.closest('label,div,fieldset,li,tr') || el.parentElement;
        const cb = container?.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
        if (cb && isVisibleSimple(cb)) el = cb;
      }
      if (!el) return { ok: false, message: `I could not find "${action.fieldHint || "checkbox"}".` };
      if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
        const want = action.checked;
        focusAndScroll(el);
        if (el.checked !== want) {
          el.click();
          await sleep(60);
          if (el.checked !== want) setNativeChecked(el, want);
        }
        flashElement(el.closest('label') as HTMLElement || el);
        const name = labelForElement(el) || action.fieldHint || "checkbox";
        return { ok: true, message: `${want ? "Checked" : "Unchecked"} ${name}.` };
      }
      return { ok: false, message: "That control is not a checkbox." };
    }

    case "set_radio": {
      const hint = action.fieldHint || "";
      const fresh = capturePageContext(window.location.pathname);
      // find radio group by field hint
      const field = fresh.fields.find((f) => f.voiceId === action.targetId && f.type === "radio-group") || fresh.fields.find((f) => f.type === "radio-group" && hintScore(hint, f.label) >= 260);
      if (field) {
        const options = field.options || [];
        const match = pickBestOption(action.optionQuery, options);
        const wanted = match?.text || action.optionQuery;
        // click actual radio input
        const radios = Array.from(document.querySelectorAll<HTMLInputElement>("input[type='radio']")).filter(isVisibleSimple);
        const targetRadio = radios.find((r) => {
          const rLabel = labelForElement(r);
          const rVal = cleanText(r.value);
          return scoreOptionMatch(wanted, rLabel) >= 300 || scoreOptionMatch(wanted, rVal) >= 300 || rLabel.toLowerCase() === wanted.toLowerCase() || rVal.toLowerCase() === wanted.toLowerCase();
        }) || radios.find((r) => {
          // match by nearby label text in same group
          const sameName = !field.name || r.name === field.name;
          if (!sameName) return false;
          const lab = labelForElement(r);
          return scoreOptionMatch(wanted, lab) >= 280 || scoreOptionMatch(wanted, r.value) >= 280;
        });
        if (targetRadio) {
          focusAndScroll(targetRadio);
          if (!targetRadio.checked) {
            targetRadio.click();
            if (!targetRadio.checked) setNativeChecked(targetRadio, true);
          }
          flashElement(targetRadio.closest("label") as HTMLElement || targetRadio);
          return { ok: true, message: `${field.label} set to ${match?.text || wanted}.` };
        }
      }
      // fallback: try select-like option click
      const clicked = await tryClickMatchingOption(action.optionQuery);
      if (clicked) return { ok: true, message: `Selected ${action.optionQuery}.` };
      return { ok: false, message: `I could not find option "${action.optionQuery}" for ${hint || "radio group"}.` };
    }

    case "select_option":
    case "fill_field": {
      const el = resolveElement(action, context);
      if (!el) return { ok: false, message: `I could not find the field "${("fieldHint" in action ? action.fieldHint : "") || "requested"}" on this screen.` };

      if (el instanceof HTMLSelectElement) {
        await waitForSelectOptions(el, 3000);
        const query = action.type === "select_option" ? action.optionQuery : action.value;
        const match = pickSelectOption(el, query);
        if (!match) {
          const opts = getSelectOptions(el).filter((o) => !o.disabled && o.text).slice(0, 6).map((o) => o.text).join(", ");
          return { ok: false, message: `I could not find "${query}" in ${labelForElement(el)}.${opts ? ` Available: ${opts}.` : ""}` };
        }
        focusAndScroll(el);
        setReactControlledValue(el, match.value);
        await sleep(80);
        // verify
        if (el.value !== match.value) setReactControlledValue(el, match.value);
        flashElement(el);
        return { ok: true, message: `${labelForElement(el)} set to ${match.text}.` };
      }

      if (isTextLike(el)) {
        const rawValue = action.type === "select_option" ? action.optionQuery : action.value;
        const fieldMeta = { label: labelForElement(el), name: el.name, placeholder: el.placeholder, type: el.type, tag: el.tagName.toLowerCase() };
        const normalized = normalizeFieldValue(rawValue, fieldMeta);
        // If input is disabled, try enabling a paired checkbox in same container (e.g. Others Fee amount).
        if ((el as HTMLInputElement).disabled) {
          const container = el.closest('label,div,fieldset,li,tr') || el.parentElement;
          const toggle = container?.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
          if (toggle && !toggle.checked && isVisibleSimple(toggle)) {
            focusAndScroll(toggle);
            toggle.click();
            await sleep(120);
          }
        }
        focusAndScroll(el);
        setReactControlledValue(el, normalized);
        await sleep(80);
        // verify and retry once if React reformatted/cleared
        if (el.value !== normalized) {
          if (el.value.trim() === "") {
            setReactControlledValue(el, normalized);
            await sleep(80);
          }
        }
        flashElement(el);

        // custom combobox: try to click matching option after typing
        if (action.type === "select_option" || el.getAttribute("role") === "combobox" || el.getAttribute("aria-haspopup") === "listbox") {
          await sleep(180);
          await tryClickMatchingOption(rawValue);
        }

        const finalValue = el.value || normalized;
        return { ok: true, message: `${labelForElement(el)} set to ${finalValue}.` };
      }

      if (el.getAttribute("contenteditable") === "true") {
        const rawValue = action.type === "select_option" ? action.optionQuery : action.value;
        focusAndScroll(el);
        el.textContent = rawValue;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        flashElement(el);
        return { ok: true, message: `${labelForElement(el)} updated.` };
      }

      // custom clickable control
      if (action.type === "select_option") {
        focusAndScroll(el);
        el.click();
        await sleep(180);
        const clicked = await tryClickMatchingOption(action.optionQuery);
        if (clicked) return { ok: true, message: `${labelForElement(el)} set to ${action.optionQuery}.` };
      }
      return { ok: false, message: "I could not type into that field." };
    }

    case "click_element": {
      const el = resolveElement(action, context);
      if (!el) return { ok: false, message: `I could not find the button "${action.elementHint || "requested"}" on this screen.` };
      focusAndScroll(el);
      flashElement(el);
      el.click();
      return { ok: true, message: `Clicked ${cleanText(el.getAttribute("aria-label") || el.textContent || action.elementHint || "button")}.` };
    }

    case "search": {
      let target: HTMLInputElement | null = null;
      if (action.targetId) {
        const el = getElementByVoiceId(action.targetId);
        if (el && isTextLike(el)) target = el as HTMLInputElement;
      }
      if (!target) {
        const inputs = Array.from(document.querySelectorAll<HTMLInputElement>("input[type='search'], input:not([type]), input[type='text']"));
        target = inputs.find((i) => isVisibleSimple(i) && /search|find|filter|lookup|quick|type name/i.test(`${i.placeholder} ${i.getAttribute("aria-label") || ""} ${i.name} ${labelForElement(i)}`)) || null;
      }
      if (!target) return { ok: false, message: "I could not find a search box on this screen." };
      focusAndScroll(target);
      setReactControlledValue(target, action.query);
      flashElement(target);
      target.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      target.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
      return { ok: true, message: `Searching for ${action.query}.` };
    }

    case "navigate":
      return { ok: true, message: `Navigating to ${action.path}.`, didNavigate: true };

    case "open_entity":
      // handled by provider (async DB lookup)
      return { ok: true, message: `Opening ${action.entityType.replace(/_/g, ' ')} ${action.query}.` };

    default:
      return { ok: false, message: "Unsupported action." };
  }
}

export async function waitForRouteAndTarget(
  targetPath: string,
  nextAction: VoiceAction | undefined,
  getPathname: () => string,
): Promise<PageContextSnapshot | null> {
  return waitFor(() => {
    const path = getPathname();
    if (!path.startsWith(targetPath)) return null;
    const ctx = capturePageContext(path);
    if (!nextAction) return ctx;
    if (nextAction.type === "fill_field" || nextAction.type === "select_option" || nextAction.type === "set_checked" || nextAction.type === "set_radio" || nextAction.type === "clear_field") {
      const hint = ("fieldHint" in nextAction ? nextAction.fieldHint : "") || "";
      if (!hint) return ctx;
      const id = findFieldByHint(hint, ctx);
      return id ? ctx : null;
    }
    if (nextAction.type === "click_element") {
      const hint = nextAction.elementHint || "";
      if (!hint) return ctx;
      const id = findActionByHint(hint, ctx);
      return id ? ctx : null;
    }
    return ctx;
  }, 5000, 150);
}

export function describeAction(action: VoiceAction): string {
  switch (action.type) {
    case "navigate": return `Navigate to ${action.path}`;
    case "open_entity": return `Open ${action.entityType} ${action.query}`;
    case "fill_field": return `Fill ${action.fieldHint || "field"} = ${action.value}`;
    case "select_option": return `Select ${action.optionQuery} in ${action.fieldHint || "field"}`;
    case "set_radio": return `Set ${action.fieldHint || "option"} to ${action.optionQuery}`;
    case "set_checked": return `${action.checked ? "Check" : "Uncheck"} ${action.fieldHint || "field"}`;
    case "clear_field": return `Clear ${action.fieldHint || "field"}`;
    case "click_element": return `Click ${action.elementHint || "element"}`;
    case "search": return `Search ${action.query}`;
    case "scroll": return `Scroll ${action.direction}`;
    case "go_back": return "Go back";
    case "close_modal": return "Close dialog";
    case "end_session": return "Close assistant";
    case "confirm_pending": return "Confirm pending action";
    case "cancel_pending": return "Cancel pending action";
    case "noop": return "No action";
  }
}
