import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getAvailableGroqChatModels } from "@/lib/voice/groq-models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ ok: false, status: "unauthorized", message: "Unauthorized" }, { status: 401 });

    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({ ok: false, status: "missing_key", message: "GROQ_API_KEY is missing on the server." });
    }

    const models = await getAvailableGroqChatModels(apiKey);
    if (!models.length) {
      return NextResponse.json({ ok: false, status: "network_error", message: "Could not discover Groq chat models." });
    }
    return NextResponse.json({ ok: true, status: "connected", message: "Groq is connected.", activeModel: models[0], availableModels: models.slice(0, 8) });
  } catch (error) {
    console.error("[Voice/Health]", error);
    return NextResponse.json({ ok: false, status: "network_error", message: "Voice health check failed." }, { status: 500 });
  }
}
