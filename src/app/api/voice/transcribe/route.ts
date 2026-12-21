import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

const GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions";

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return NextResponse.json({ ok: false, error: "Voice assistant is not configured. Missing GROQ_API_KEY." }, { status: 503 });

    const form = await request.formData().catch(() => null);
    const audio = form?.get("audio");
    if (!(audio instanceof File) || audio.size === 0) {
      return NextResponse.json({ ok: false, error: "Audio file is required." }, { status: 400 });
    }
    if (audio.size > 8 * 1024 * 1024) {
      return NextResponse.json({ ok: false, error: "Audio is too large." }, { status: 413 });
    }

    const forward = new FormData();
    forward.append("file", audio, audio.name || "speech.webm");
    forward.append("model", "whisper-large-v3-turbo");
    forward.append("language", "en");
    forward.append("temperature", "0");
    forward.append("prompt", "RCLD Islampur ERP, DOM, DCA, ADCA, PGDCA, Tally, AEC, RCLD, MR No, Synoptic, Batch, Dropout, Referral, Registration, Student, Fees, Islampur.");

    const res = await fetch(GROQ_TRANSCRIBE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: forward,
      cache: "no-store",
    });

    if (!res.ok) {
      const err = await res.text().catch(() => "");
      console.error("[voice/transcribe]", { status: res.status, body: err.slice(0, 300) });
      return NextResponse.json({ ok: false, error: "Could not transcribe audio." }, { status: 502 });
    }

    const data = await res.json() as { text?: string };
    return NextResponse.json({ ok: true, text: (data.text || "").trim() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Transcription failed";
    console.error("[voice/transcribe]", { message });
    return NextResponse.json({ ok: false, error: "Voice transcription failed." }, { status: 500 });
  }
}
