import type { PageActionSnapshot, PageContextSnapshot, PageFieldSnapshot } from "./types";

const MAX_FIELDS = 90;
const MAX_ACTIONS = 60;
const MAX_NAV_LINKS = 50;

function isVisible(el: HTMLElement): boolean {
  if (el.closest('[data-voice-ui="true"]')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function clean(text: string | null | undefined): string {
  return (text || "").replace(/\s+/g, " ").trim().replace(/[:*]+$/, "").trim();
}

function cleanRaw(text: string | null | undefined): string {
  return (text || "").replace(/\s+/g, " ").trim();
}

function directText(el: HTMLElement): string {
  const bits: string[] = [];
  el.childNodes.forEach((n) => { if (n.nodeType === Node.TEXT_NODE) bits.push(n.textContent || ""); });
  return clean(bits.join(" "));
}

function isFieldElementLike(el: HTMLElement): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) {
    const t = (el.type || '').toLowerCase();
    return !['checkbox','radio','hidden','file','submit','button','reset','image'].includes(t);
  }
  return el.getAttribute('contenteditable') === 'true';
}

function countFieldGroups(container: HTMLElement): number {
  const controls = Array.from(container.querySelectorAll<HTMLElement>("input,select,textarea")).filter((c) => {
    const t = (c as HTMLInputElement).type?.toLowerCase?.() || "";
    return t !== "hidden";
  });
  // radio group counts as one
  const names = new Set<string>();
  let count = 0;
  for (const c of controls) {
    if (c instanceof HTMLInputElement && c.type.toLowerCase() === "radio" && c.name) {
      const k = `radio:${c.name}`;
      if (names.has(k)) continue;
      names.add(k);
      count++;
    } else {
      count++;
    }
  }
  return count;
}

function labelFromWrapper(el: HTMLElement): string {
  let current: HTMLElement | null = el.parentElement;
  for (let depth = 0; current && depth < 4; depth++) {
    if (current.matches("form,body,main,section,nav,aside")) break;
    const groupCount = countFieldGroups(current);
    if (groupCount > 1 && !(el instanceof HTMLInputElement && el.type === "radio")) {
      // still look for a label that is directly for this control's wrapper
    }
    const candidates = Array.from(current.querySelectorAll<HTMLElement>("label,span,p,div,strong,b,h1,h2,h3,h4,h5,h6,dt,th"));
    for (const cand of candidates) {
      if (cand === el || cand.contains(el) || el.contains(cand)) continue;
      if (!isVisible(cand)) continue;
      if (cand.querySelector("input,select,textarea,button,a")) continue;
      const t = clean(cand.textContent);
      if (!t || t.length > 70) continue;
      // prefer candidates that appear before the element
      const pos = cand.compareDocumentPosition(el);
      const before = Boolean(pos & Node.DOCUMENT_POSITION_FOLLOWING);
      if (!before && groupCount > 1) continue;
      if (/^(submit|save|cancel|close|yes|no|ok|search)$/i.test(t)) continue;
      return t;
    }
    if (groupCount <= 1) {
      current = current.parentElement;
      continue;
    }
    // if too many groups, stop climbing
    if (groupCount > 2) break;
    current = current.parentElement;
  }
  return "";
}

function labelFor(el: HTMLElement): string {
  const explicit = clean(el.getAttribute("data-voice-label"));
  if (explicit) return explicit;

  const aria = clean(el.getAttribute("aria-label"));
  if (aria) return aria;
  const labelledBy = el.getAttribute("aria-labelledby");
  if (labelledBy) {
    const t = clean(document.getElementById(labelledBy)?.textContent);
    if (t) return t;
  }

  if (el.id) {
    const lab = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (lab && isVisible(lab as HTMLElement)) { const t = clean(lab.textContent); if (t) return t; }
  }

  const wrapping = el.closest("label");
  if (wrapping) {
    const clone = wrapping.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("input,select,textarea,button,svg").forEach((n) => n.remove());
    const t = clean(clone.textContent);
    if (t) return t;
  }

  const wrapperLabel = labelFromWrapper(el);
  if (wrapperLabel) return wrapperLabel;

  // table header
  const td = el.closest("td,th") as HTMLElement | null;
  if (td) {
    const table = td.closest("table");
    const row = td.closest("tr");
    if (table && row) {
      const cells = Array.from(row.children);
      const idx = cells.indexOf(td);
      const th = table.querySelectorAll("thead th")[idx] as HTMLElement | undefined;
      const t = clean(th?.textContent);
      if (t) return t;
    }
  }

  const ph = clean((el as HTMLInputElement).placeholder);
  if (ph) return ph;
  const name = clean(el.getAttribute("name"));
  if (name) return name.replace(/[_\-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
  const id = clean(el.id);
  if (id) return id.replace(/[_\-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
  return el.tagName.toLowerCase();
}

function activeRoot(): ParentNode {
  const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], [aria-modal="true"], .modal, [data-modal="true"]'))
    .filter(isVisible);
  return dialogs[dialogs.length - 1] || document;
}

export function capturePageContext(pathname: string): PageContextSnapshot {
  const root = activeRoot();
  const fields: PageFieldSnapshot[] = [];
  const actions: PageActionSnapshot[] = [];
  const navLinks: Array<{ text: string; path: string }> = [];
  let fseq = 1;
  let bseq = 1;
  const seen = new Set<string>();
  const radioGroups = new Map<string, { label: string; voiceId: string; options: Array<{ value: string; text: string }>; currentValue: string; required: boolean; name: string }>();

  const controls = Array.from(root.querySelectorAll<HTMLElement>("input, select, textarea, [contenteditable='true'], [role='combobox']"));
  for (const el of controls) {
    if (fields.length >= MAX_FIELDS) break;
    if (!isVisible(el)) continue;
    const tag = el.tagName.toLowerCase();
    const type = cleanRaw((el as HTMLInputElement).type || (el.getAttribute("contenteditable") === "true" ? "contenteditable" : el.getAttribute("role") || tag)).toLowerCase();
    if (type === "hidden" || type === "file" || type === "submit" || type === "button" || type === "reset" || type === "image") continue;
    const isDisabled = Boolean((el as HTMLInputElement).disabled || el.getAttribute("aria-disabled") === "true");
    // Keep disabled controls discoverable when they are paired with an enable checkbox (e.g. Others Fee amount inputs),
    // but skip most disabled controls to reduce noise.
    if (isDisabled) {
      const wrapper = el.closest("label,div,fieldset");
      const hasToggle = wrapper?.querySelector('input[type="checkbox"],input[type="radio"]');
      const isTextual = isFieldElementLike(el);
      if (!(hasToggle && isTextual)) continue;
    }

    if (el instanceof HTMLInputElement && type === "radio") {
      const name = el.name || `__radio_${fseq}`;
      const groupKey = `radio:${name}`;
      let group = radioGroups.get(groupKey);
      if (!group) {
        const legend = clean(el.closest("fieldset")?.querySelector("legend")?.textContent) || labelFromWrapper(el) || labelFor(el);
        group = { label: legend || name, voiceId: el.getAttribute("data-voice-id") || `f${fseq++}`, options: [], currentValue: "", required: el.required, name };
        radioGroups.set(groupKey, group);
      }
      const optionLabel = (() => {
        const lab = el.closest("label");
        if (lab) { const c = lab.cloneNode(true) as HTMLElement; c.querySelectorAll("input").forEach(n=>n.remove()); const t = clean(c.textContent); if (t) return t; }
        return clean(el.value) || "Option";
      })();
      if (!el.getAttribute("data-voice-id")) el.setAttribute("data-voice-id", `${group.voiceId}_${group.options.length + 1}`);
      group.options.push({ value: cleanRaw(el.value), text: optionLabel });
      if (el.checked) group.currentValue = optionLabel;
      continue;
    }

    const label = labelFor(el);
    const key = `${tag}|${type}|${label}|${(el as HTMLInputElement).name || ""}|${el.id || ""}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const voiceId = el.getAttribute("data-voice-id")?.startsWith("f") ? el.getAttribute("data-voice-id")! : `f${fseq++}`;
    el.setAttribute("data-voice-id", voiceId);
    const optionEls = tag === "select" ? Array.from((el as HTMLSelectElement).options).slice(0, 100) : [];
    let currentValue = "";
    if (type === "password") currentValue = "[REDACTED]";
    else if (type === "checkbox") currentValue = (el as HTMLInputElement).checked ? "checked" : "unchecked";
    else if (tag === "select") {
      const sel = el as HTMLSelectElement;
      currentValue = cleanRaw(sel.selectedOptions?.[0]?.textContent || sel.value || "");
    } else currentValue = cleanRaw((el as HTMLInputElement).value || el.textContent || "").slice(0, 260);

    fields.push({
      voiceId,
      tag,
      type,
      label: label.slice(0, 220),
      name: cleanRaw((el as HTMLInputElement).name).slice(0, 160),
      placeholder: cleanRaw((el as HTMLInputElement).placeholder).slice(0, 160),
      currentValue,
      required: Boolean((el as HTMLInputElement).required || el.getAttribute("aria-required") === "true"),
      disabled: Boolean((el as HTMLInputElement).disabled),
      options: optionEls.map((o) => ({ value: cleanRaw(o.value).slice(0, 260), text: cleanRaw(o.textContent).slice(0, 260) })),
      role: clean(el.getAttribute("role")).slice(0, 40),
    });
  }

  for (const group of radioGroups.values()) {
    if (fields.length >= MAX_FIELDS) break;
    fields.push({
      voiceId: group.voiceId,
      tag: "input",
      type: "radio-group",
      label: group.label.slice(0, 220),
      name: group.name,
      placeholder: "",
      currentValue: group.currentValue,
      required: group.required,
      disabled: false,
      options: group.options.slice(0, 20),
      role: "radiogroup",
    });
  }

  const clickables = Array.from(root.querySelectorAll<HTMLElement>("button, a[href], [role='button'], [role='tab'], [role='menuitem'], input[type='submit'], input[type='button']"));
  for (const el of clickables) {
    if (actions.length >= MAX_ACTIONS) break;
    if (!isVisible(el)) continue;
    if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") continue;
    if (el.closest('[data-voice-ui="true"]')) continue;
    const text = cleanRaw(el.getAttribute("aria-label")) || cleanRaw(el.getAttribute("title")) || cleanRaw(el.textContent) || directText(el) || cleanRaw((el as HTMLInputElement).value);
    if (!text) continue;
    const existing = el.getAttribute("data-voice-id");
    const voiceId = existing?.startsWith("b") ? existing : `b${bseq++}`;
    el.setAttribute("data-voice-id", voiceId);
    const lower = text.toLowerCase();
    const type = cleanRaw((el as HTMLInputElement).type).toLowerCase();
    const isDestructiveOrSubmit = type === "submit" || /(\bsave\b|\bsubmit\b|\bdelete\b|\bremove\b|\bcreate\b|\bupdate\b|\bconfirm\b|\bpay\b|\bcollect\b|\bdrop\b|\barchive\b|\bapprove\b|\bshift\b)/.test(lower);
    actions.push({
      voiceId,
      tag: el.tagName.toLowerCase(),
      text: text.slice(0, 220),
      kind: clean(el.getAttribute("role")) || type || "button",
      isDestructiveOrSubmit,
      disabled: Boolean((el as HTMLButtonElement).disabled),
    });
  }

  // nav links (sidebar/header tabs)
  const navRoots = Array.from(document.querySelectorAll<HTMLElement>("aside, nav, header"));
  for (const navRoot of navRoots) {
    for (const a of Array.from(navRoot.querySelectorAll<HTMLAnchorElement>("a[href]"))) {
      if (navLinks.length >= MAX_NAV_LINKS) break;
      if (!isVisible(a)) continue;
      const href = a.getAttribute("href") || "";
      if (!href.startsWith("/dashboard")) continue;
      const text = cleanRaw(a.textContent) || cleanRaw(a.getAttribute("aria-label")) || cleanRaw(a.getAttribute("title"));
      if (!text) continue;
      if (navLinks.some((n) => n.path === href && n.text === text)) continue;
      navLinks.push({ text: text.slice(0, 120), path: href });
    }
  }

  const heading = clean((root.querySelector("h1, h2, [role='heading']") as HTMLElement | null)?.textContent).slice(0, 220);
  const activeModal = root !== document
    ? (clean((root.querySelector("h1,h2,h3,[role='heading']") as HTMLElement | null)?.textContent) || "Dialog").slice(0, 220)
    : "";

  return { pathname, title: clean(document.title).slice(0, 220), heading, activeModal, fields, actions, navLinks };
}

export function getElementByVoiceId(voiceId: string): HTMLElement | null {
  if (!voiceId) return null;
  const el = document.querySelector<HTMLElement>(`[data-voice-id="${CSS.escape(voiceId)}"]`);
  return el && isVisible(el) ? el : null;
}

export function clearVoiceIds(): void {
  document.querySelectorAll<HTMLElement>("[data-voice-id]").forEach((el) => el.removeAttribute("data-voice-id"));
}
