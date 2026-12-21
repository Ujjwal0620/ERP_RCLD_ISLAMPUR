import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { routeCatalogForPrompt, resolveRouteFromText } from "@/lib/voice/routes-catalog";
import { interpretRequestSchema, interpretResponseSchema, type InterpretResponse } from "@/lib/voice/types";
import { GROQ_CHAT_URL, extractJsonObject, getAvailableGroqChatModels, invalidateGroqModelCache, isReasoningModel } from "@/lib/voice/groq-models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

function buildSystemPrompt() {
  return `You are "Hey ERP", the voice assistant for RCLD Islampur ERP (Indian computer training institute).
Convert the user's spoken command into safe JSON actions for the live ERP screen.

Return JSON only (no markdown). Shape:
{
  "spokenReply": "short one-sentence Indian-English reply",
  "actions": [ ... ],
  "requiresConfirmation": null or {"summary":"...","actionsToRun":[...]}
}

Action types:
- {"type":"navigate","path":"/dashboard/...","label":"optional"}
- {"type":"open_entity","entityType":"student_profile|student_fee_ledger|batch|batch_sheet","query":"22002 / AEC-1045 / Arup Barai / A12"}
- {"type":"fill_field","targetId":"f1","fieldHint":"Student Name","value":"Rahul Das"}
- {"type":"select_option","targetId":"f2","fieldHint":"Course","optionQuery":"DOM"}
- {"type":"set_radio","targetId":"f3","fieldHint":"Gender","optionQuery":"Male"}
- {"type":"set_checked","targetId":"f4","fieldHint":"Lab Charge","checked":true}
- {"type":"clear_field","targetId":"f5","fieldHint":"Mobile Number"}
- {"type":"click_element","targetId":"b1","elementHint":"Save Registration"}
- {"type":"search","targetId":"f6","query":"Rahul"}
- {"type":"scroll","direction":"up|down|top|bottom"}
- {"type":"go_back"}
- {"type":"close_modal"}
- {"type":"end_session"}
- {"type":"confirm_pending"}
- {"type":"cancel_pending"}
- {"type":"noop"}

ERP routes (exact paths):
${routeCatalogForPrompt()}

Rules:
- Use live pageContext.fields/actions/navLinks. Prefer exact targetId from pageContext and ALWAYS include fieldHint/elementHint.
- Navigation examples: "open students", "go to register student", "new admission", "open batches", "open courses", "open course content", "open subjects", "open fees", "open dropouts", "open referrals", "open marketing", "open synoptic report", "open employees", "open attendance", "open id cards", "open photo manager", "open back office", "open settings", "open dashboard", "students page kholo".
- Deep entity navigation: "open student profile 22002", "open student AEC-1045", "open profile of Arup Barai" => open_entity student_profile. "open fee ledger of 22002", "open fee entry for AEC-1045", "collect fee for Arup Barai" => open_entity student_fee_ledger. "open batch A12" => open_entity batch. "open batch sheet A12" => open_entity batch_sheet.
- If user is already on a student profile and says "open fee ledger" / "collect fee" with no name/code, emit click_element for the Fees tab/button if visible, else navigate to current profile + "?tab=fees".
- If user gives only "<Field> <Value>" (e.g. "Course DOM", "Registration AEC 1045", "Name Rahul Das", "Father name Suresh Das", "Mobile 9876543210", "DOB 6 July 2002", "Gender Male", "Address Islampur", "Referral Amit", "MR No 5786", "Installment 600", "Lab charge 20"), map to the closest visible field from pageContext.
- For native select/custom dropdown use select_option. For radio group use set_radio. For checkbox use set_checked. For text/date/number/tel/email/textarea use fill_field.
- For paired checkbox+amount fields like "Enable lab charge" / "Check lab charge" / "Tick lab charge" => set_checked true. "Disable/uncheck lab charge" => set_checked false. "Lab charge 20" => fill_field on the Lab Charge amount input (executor will auto-enable checkbox if needed).
- "Click/press <button>" => click_element.
- Support multi-field and chained commands in one actions array.
- Field synonyms: Registration/Reg No/Registration Number/Student Code/St Code/Roll No => registration/student code input; Phone/Mobile/Contact/WhatsApp => mobile/phone input; DOB/Date of birth/Birthday => DOB input; Father/Guardian/Father's Name => father/guardian input; Referral/Marketing/Referred by/Source => referral field.
- Normalize obvious values: "AEC 1045" / "aec dash 1045" => "AEC-1045"; keep course codes like DOM/DCA/ADCA/PGDCA/Tally.
- NEVER directly execute dangerous actions (submit/save/create/update/delete/remove/archive/collect payment/dropout/shift/confirm sensitive). Put them in requiresConfirmation.actionsToRun and ask for explicit Yes/No. actions must be [].
- If pendingConfirmation exists: yes/confirm/proceed/haan/kar do/ok => confirm_pending. no/cancel/nahi/mat karo => cancel_pending.
- close/stop/exit/shut down/goodbye/band karo => end_session with spokenReply "Goodbye Master."
- Only use noop when genuinely unrelated/gibberish or impossible from current context. If field is not on current page, say which page to open.
- Keep spokenReply crisp, <= 18 words, no markdown/emojis. Never mention internal IDs.`;
}

function safeJsonParse(text: string): unknown {
  return JSON.parse(extractJsonObject(text));
}

function normalizeAction(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") return null;
  const a = { ...(raw as Record<string, unknown>) };
  const typeRaw = String(a.type || "").toLowerCase().trim();
  const typeMap: Record<string, string> = {
    fill: "fill_field", type: "fill_field", input: "fill_field", set_field: "fill_field",
    select: "select_option", choose: "select_option", dropdown: "select_option",
    radio: "set_radio", check: "set_checked", checkbox: "set_checked", toggle: "set_checked",
    clear: "clear_field", click: "click_element", press: "click_element", button: "click_element",
    open: "navigate", goto: "navigate", go_to: "navigate", route: "navigate",
    back: "go_back", close: "close_modal", end: "end_session", confirm: "confirm_pending", cancel: "cancel_pending",
    open_student: "open_entity", open_batch: "open_entity", open_fee_ledger: "open_entity",
  };
  a.type = typeMap[typeRaw] || typeRaw;
  if (a.type === "navigate" && !a.path && typeof a.label === "string") {
    const resolved = resolveRouteFromText(a.label);
    if (resolved) a.path = resolved;
  }
  if (a.type === "navigate" && typeof a.path === "string" && !a.path.startsWith("/")) {
    const resolved = resolveRouteFromText(a.path);
    if (resolved) a.path = resolved;
  }
  if (typeof a.fieldHint !== "string" && typeof a.hint === "string") a.fieldHint = a.hint;
  if (typeof a.elementHint !== "string" && typeof a.hint === "string") a.elementHint = a.hint;
  if (typeof a.optionQuery !== "string" && typeof a.value === "string" && a.type === "select_option") a.optionQuery = a.value;
  if (typeof a.optionQuery !== "string" && typeof a.value === "string" && a.type === "set_radio") a.optionQuery = a.value;
  for (const k of Object.keys(a)) { if (a[k] === null) delete a[k]; }
  return a;
}

function preValidateModelOutput(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const obj = { ...(raw as Record<string, unknown>) };
  for (const k of Object.keys(obj)) { if (obj[k] === null && k !== "requiresConfirmation") delete obj[k]; }
  if (!obj.actions && obj.action) obj.actions = [obj.action];
  if (Array.isArray(obj.actions)) obj.actions = obj.actions.map(normalizeAction).filter(Boolean);
  const rc = obj.requiresConfirmation;
  if (rc && typeof rc === "object") {
    const rco = { ...(rc as Record<string, unknown>) };
    if (!rco.actionsToRun && rco.action) rco.actionsToRun = [rco.action];
    if (Array.isArray(rco.actionsToRun)) rco.actionsToRun = rco.actionsToRun.map(normalizeAction).filter(Boolean);
    obj.requiresConfirmation = rco;
  }
  if (typeof obj.spokenReply !== "string") obj.spokenReply = "Okay.";
  return obj;
}

function isDangerousActionHint(hint: string) {
  return /(\bsave\b|\bsubmit\b|\bdelete\b|\bremove\b|\bcreate\b|\bupdate\b|\bconfirm\b|\bpay\b|\bcollect\b|\bdrop\b|\barchive\b|\bapprove\b|\bshift\b)/i.test(hint);
}

async function callGroqModel(apiKey: string, model: string, messages: Array<{ role: string; content: string }>) {
  const base: Record<string, unknown> = {
    model,
    messages,
    temperature: 0.05,
  };
  if (isReasoningModel(model)) {
    base.max_completion_tokens = 1800;
    base.reasoning_effort = "low";
  } else {
    base.max_tokens = 1024;
  }
  // Try with json response_format first, then fallback if 400.
  const attempts: Array<Record<string, unknown>> = [
    { ...base, response_format: { type: "json_object" } },
    { ...base },
  ];
  // also try without reasoning_effort if model rejects it
  if (base.reasoning_effort) attempts.push({ ...base, response_format: { type: "json_object" }, reasoning_effort: undefined });

  let lastRes: Response | null = null;
  let lastBody = "";
  for (const payload of attempts) {
    const cleanedPayload = Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(GROQ_CHAT_URL, {
        method: "POST",
        headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(cleanedPayload),
        cache: "no-store",
        signal: controller.signal,
      });
      const body = await res.text().catch(() => "");
      lastRes = new Response(body, { status: res.status, headers: res.headers });
      lastBody = body;
      if (res.ok) return { ok: true as const, response: res, bodyText: body, model };
      // retry on unsupported param/schema errors
      if (res.status === 400 && /response_format|reasoning_effort|json_object|unsupported|unknown/i.test(body)) {
        console.warn("[Voice/Interpret] Retrying model without optional params", { model, status: res.status, body: body.slice(0, 300) });
        continue;
      }
      return { ok: false as const, response: res, bodyText: body, model };
    } catch (err) {
      lastBody = err instanceof Error ? err.message : String(err);
      console.error("[Voice/Interpret] Model request failed", { model, error: lastBody });
      lastRes = null;
    } finally {
      clearTimeout(timeout);
    }
  }
  return { ok: false as const, response: lastRes, bodyText: lastBody, model };
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ ok: false, errorCode: "UNAUTHORIZED", error: "Unauthorized" }, { status: 401 });

    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({ ok: false, errorCode: "MISSING_API_KEY", spokenReply: "Groq API key is missing on the server. Please check environment settings.", actions: [] }, { status: 503 });
    }

    const body = await request.json().catch(() => null);
    const parsed = interpretRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, errorCode: "BAD_REQUEST", error: "Invalid voice request." }, { status: 400 });
    }
    const input = parsed.data;

    console.log("[Voice/Interpret] 🎙️ User Command:", JSON.stringify(input.transcript), "| Page:", input.pathname, "| Fields:", input.pageContext?.fields?.length || 0, "| Buttons:", input.pageContext?.actions?.length || 0);

    const quickRoute = !input.pendingConfirmation ? resolveRouteFromText(input.transcript) : null;
    const hasExtraIntent = /\b(and|then|set|fill|type|select|click|submit|save|delete|search|name|mobile|course|registration|reg|fee|dob|gender|address|father|mother|mr|installment|lab|enable|disable)\b/i.test(input.transcript);

    const messages = [
      { role: "system", content: buildSystemPrompt() },
      ...input.history.map((h) => ({ role: h.role, content: h.text })),
      {
        role: "user",
        content: JSON.stringify({
          transcript: input.transcript,
          pathname: input.pathname,
          pageContext: input.pageContext || { pathname: input.pathname, title: "", heading: "", activeModal: "", fields: [], actions: [], navLinks: [] },
          pendingConfirmation: input.pendingConfirmation || null,
        }),
      },
    ];

    let ranked = await getAvailableGroqChatModels(apiKey);
    if (!ranked.length) {
      // fallback static candidates if model listing failed
      ranked = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b", "llama-3.3-70b-versatile"];
    }
    const candidates = ranked.slice(0, 4);

    let content = "";
    let usedModel = "";
    let lastStatus = 0;
    let lastBody = "";
    for (const model of candidates) {
      const result = await callGroqModel(apiKey, model, messages);
      if (result.ok) {
        const data = JSON.parse(result.bodyText) as { choices?: Array<{ message?: { content?: string } }> };
        content = data.choices?.[0]?.message?.content || "{}";
        usedModel = model;
        break;
      }
      lastStatus = result.response?.status || 0;
      lastBody = result.bodyText || "";
      console.error("[Voice/Interpret] Groq model failed", { model, status: lastStatus, body: lastBody.slice(0, 500) });
      if (lastStatus === 401 || lastStatus === 403) {
        return NextResponse.json({ ok: false, errorCode: "INVALID_API_KEY", spokenReply: "The Groq API key was rejected. Please verify the key and restart the server.", actions: [] }, { status: 502 });
      }
      if (lastStatus === 404) {
        invalidateGroqModelCache();
        continue;
      }
      if (lastStatus === 429 || lastStatus === 503 || lastStatus === 400 || lastStatus === 0) {
        continue;
      }
      // other errors: try next model too
    }

    if (!usedModel) {
      if (quickRoute && !hasExtraIntent) {
        return NextResponse.json({ ok: true, modelUsed: "local-fallback", spokenReply: `Opening ${quickRoute}.`, actions: [{ type: "navigate", path: quickRoute }], requiresConfirmation: null });
      }
      return NextResponse.json({ ok: false, errorCode: "GROQ_ERROR", spokenReply: "I could not reach the AI model right now. Please try again.", actions: [] }, { status: 502 });
    }

    let raw: unknown;
    try {
      raw = preValidateModelOutput(safeJsonParse(content));
    } catch (e) {
      console.error("[Voice/Interpret] JSON parse failed", { model: usedModel, content: content.slice(0, 800), error: e instanceof Error ? e.message : e });
      if (quickRoute && !hasExtraIntent) {
        return NextResponse.json({ ok: true, modelUsed: usedModel, spokenReply: `Opening ${quickRoute}.`, actions: [{ type: "navigate", path: quickRoute }], requiresConfirmation: null });
      }
      return NextResponse.json({ ok: true, modelUsed: usedModel, spokenReply: "Sorry, I did not catch that. Please say it again.", actions: [{ type: "noop" }], requiresConfirmation: null });
    }

    const result = interpretResponseSchema.safeParse(raw);
    if (!result.success) {
      console.error("[Voice/Interpret] invalid model JSON", { model: usedModel, issues: result.error.flatten() });
      if (quickRoute && !hasExtraIntent) {
        return NextResponse.json({ ok: true, modelUsed: usedModel, spokenReply: `Opening ${quickRoute}.`, actions: [{ type: "navigate", path: quickRoute }], requiresConfirmation: null });
      }
      return NextResponse.json({ ok: true, modelUsed: usedModel, spokenReply: "Sorry, I did not catch that. Please say it again.", actions: [{ type: "noop" }], requiresConfirmation: null });
    }

    console.log("[Voice/Interpret] 🤖 Model:", usedModel, "| Actions:", JSON.stringify(result.data.actions), "| Reply:", JSON.stringify(result.data.spokenReply));

    const dangerousClick = result.data.actions.find((a): a is Extract<typeof a, {type:"click_element"}> => a.type === "click_element" && isDangerousActionHint(a.elementHint || ""));
    if (dangerousClick && !result.data.requiresConfirmation) {
      return NextResponse.json({
        ok: true,
        modelUsed: usedModel,
        spokenReply: "That action needs confirmation. Should I proceed? Say Yes to confirm or No to cancel.",
        actions: [],
        requiresConfirmation: { summary: `Run action: ${dangerousClick.elementHint || "requested action"}`, actionsToRun: result.data.actions },
      } satisfies { ok: true; modelUsed: string } & InterpretResponse);
    }

    return NextResponse.json({ ok: true, modelUsed: usedModel, ...result.data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Voice interpret failed";
    console.error("[Voice/Interpret] ❌", { message });
    return NextResponse.json({ ok: false, errorCode: "SERVER_ERROR", spokenReply: "Voice assistant had an error. Please try again.", actions: [] }, { status: 500 });
  }
}
