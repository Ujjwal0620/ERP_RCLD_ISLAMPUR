export const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
export const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models";

type GroqModel = { id?: string; active?: boolean; object?: string };

type CacheState = {
  fetchedAt: number;
  models: string[];
};

let cache: CacheState | null = null;
const CACHE_TTL_MS = 10 * 60 * 1000;

const NON_CHAT_RE = /whisper|orpheus|guard|safeguard|tts|embed|audio|speech|vision-preview/i;

const PREFERRED = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3.8-27b",
  "qwen/qwen3-32b",
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
];

export function invalidateGroqModelCache() {
  cache = null;
}

export function rankGroqModels(models: string[], envModel?: string): string[] {
  const unique = Array.from(new Set(models.filter(Boolean)));
  const out: string[] = [];
  const env = envModel?.trim();
  if (env && unique.includes(env)) out.push(env);
  for (const m of PREFERRED) if (unique.includes(m) && !out.includes(m)) out.push(m);
  for (const m of unique) if (!out.includes(m)) out.push(m);
  return out;
}

export async function getAvailableGroqChatModels(apiKey: string): Promise<string[]> {
  const now = Date.now();
  if (cache && now - cache.fetchedAt < CACHE_TTL_MS) return cache.models;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(GROQ_MODELS_URL, {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) {
      console.error("[Voice/Groq] Failed to list models", { status: res.status });
      return cache?.models || [];
    }
    const data = await res.json() as { data?: GroqModel[] };
    const models = (data.data || [])
      .filter((m) => m && m.active !== false && typeof m.id === "string")
      .map((m) => m.id as string)
      .filter((id) => !NON_CHAT_RE.test(id));
    const ranked = rankGroqModels(models, process.env.GROQ_MODEL);
    cache = { fetchedAt: now, models: ranked };
    console.log("[Voice/Groq] Accessible chat models:", ranked.slice(0, 12));
    return ranked;
  } catch (error) {
    console.error("[Voice/Groq] Model discovery error", error instanceof Error ? error.message : error);
    return cache?.models || [];
  } finally {
    clearTimeout(timeout);
  }
}

export function isReasoningModel(model: string): boolean {
  return /(^|\/)(gpt-oss|qwen|deepseek-r1|o1|o3)/i.test(model);
}

export function stripThinkBlocks(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

export function extractJsonObject(text: string): string {
  const cleaned = stripThinkBlocks(text).trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : cleaned).trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start >= 0 && end > start) return candidate.slice(start, end + 1);
  return candidate;
}
