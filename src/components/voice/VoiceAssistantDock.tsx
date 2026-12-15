"use client";

import { useState } from "react";
import { Mic, MicOff, Pause, Play, Send, X, Volume2, VolumeX } from "lucide-react";
import { useVoiceAssistant } from "./VoiceAssistantProvider";

function statusLabel(state: string) {
  switch (state) {
    case "LISTENING": return "Listening...";
    case "PROCESSING": return "Thinking...";
    case "SPEAKING": return "Speaking...";
    case "EXECUTING": return "Working...";
    case "AWAITING_CONFIRMATION": return "Confirm Action";
    case "PAUSED": return "Paused";
    case "WAKE_STANDBY": return "Wake word on";
    default: return "Ready";
  }
}

function statusClass(state: string) {
  switch (state) {
    case "LISTENING": return "bg-emerald-100 text-emerald-700";
    case "PROCESSING":
    case "EXECUTING": return "bg-amber-100 text-amber-700";
    case "SPEAKING": return "bg-blue-100 text-blue-700";
    case "AWAITING_CONFIRMATION": return "bg-rose-100 text-rose-700";
    case "PAUSED": return "bg-slate-200 text-slate-700";
    case "WAKE_STANDBY": return "bg-emerald-50 text-emerald-700";
    default: return "bg-slate-100 text-slate-600";
  }
}

export default function VoiceAssistantDock() {
  const v = useVoiceAssistant();
  const [typed, setTyped] = useState("");

  return (
    <div
      data-voice-ui="true"
      className="voice-assistant-root print:hidden fixed bottom-5 right-5 z-[70] flex flex-col items-end gap-3"
      aria-live="polite"
    >
      {v.isOpen && (
        <div className="w-[340px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900">Hey ERP</span>
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusClass(v.state)}`}>
                  {v.state === "LISTENING" ? <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> : null}
                  {statusLabel(v.state)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`inline-block h-2 w-2 rounded-full ${v.aiStatus === 'connected' ? 'bg-emerald-500' : v.aiStatus === 'checking' ? 'bg-amber-400 animate-pulse' : 'bg-rose-500'}`} title={v.aiStatusMessage} />
                <p className="truncate text-[11px] text-slate-500" title={v.aiStatusMessage}>{v.aiStatus === 'connected' ? 'AI Ready' : v.aiStatus === 'checking' ? 'Checking AI...' : v.aiStatusMessage}</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button type="button" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" title={v.state === "PAUSED" ? "Resume" : "Pause"} onClick={v.state === "PAUSED" ? v.resume : v.pause}>
                {v.state === "PAUSED" ? <Play size={15} /> : <Pause size={15} />}
              </button>
              <button type="button" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" title={v.ttsMuted ? "Unmute voice" : "Mute voice"} onClick={v.toggleMute}>
                {v.ttsMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              </button>
              <button type="button" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100" title="Close" onClick={() => v.closeAssistant(true)}>
                <X size={16} />
              </button>
            </div>
          </div>

          <div className="space-y-2 px-3 py-3">
            <div className="rounded-xl bg-slate-50 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">You</p>
              <p className="min-h-[18px] text-xs text-slate-700">{v.interimTranscript || v.transcript || (v.state === "LISTENING" ? "Speak now..." : "—")}</p>
            </div>
            <div className="rounded-xl bg-blue-50 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-400">Hey ERP</p>
              <p className="min-h-[18px] text-xs text-slate-700">{v.lastReply || "Hello Master, how may I help you?"}</p>
            </div>

            {v.pendingConfirmation && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2">
                <p className="text-[11px] font-semibold text-rose-700">Confirmation needed</p>
                <p className="mt-1 text-xs text-rose-800">{v.pendingConfirmation.summary}</p>
                <p className="mt-1 text-[11px] text-rose-600">Say &quot;Yes&quot; or &quot;No&quot;.</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700" onClick={v.confirmPending}>Confirm</button>
                  <button type="button" className="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100" onClick={v.cancelPending}>Cancel</button>
                </div>
              </div>
            )}

            <div className="max-h-24 overflow-auto rounded-lg border border-slate-100 px-2 py-1.5">
              {v.logs.length === 0 ? <p className="text-[11px] text-slate-400">Action log will appear here.</p> : (
                <ul className="space-y-1">
                  {v.logs.slice(0, 4).map((log) => (
                    <li key={log.id} className={`text-[11px] ${log.kind === "err" ? "text-rose-600" : log.kind === "ok" ? "text-emerald-700" : "text-slate-500"}`}>{log.text}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={v.wakeWordEnabled} onChange={v.toggleWakeWord} />
                <span>Wake word “Hey ERP”</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2" title={v.supportsSpeechRecognition ? "Use Groq Whisper instead of browser speech recognition" : "Browser speech recognition unavailable; Whisper mode is recommended"}>
                <input type="checkbox" checked={v.whisperMode} onChange={v.toggleWhisperMode} />
                <span>Whisper STT</span>
              </label>
            </div>

            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const t = typed.trim();
                if (!t) return;
                v.submitTypedCommand(t);
                setTyped("");
              }}
            >
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="Type a command..."
                className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 text-xs outline-none focus:border-blue-400"
              />
              <button type="submit" className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white hover:bg-slate-800" title="Send command">
                <Send size={14} />
              </button>
            </form>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => (v.isOpen ? v.closeAssistant(true) : v.openAndGreet())}
        className="group inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-lg hover:border-blue-300 hover:text-blue-700"
        title="Hey ERP voice assistant"
      >
        <span className="relative inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-white">
          {v.isOpen && v.state === "LISTENING" ? <Mic size={16} className="animate-pulse" /> : v.isOpen ? <MicOff size={16} /> : <Mic size={16} />}
          {v.wakeWordEnabled && !v.isOpen && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />}
        </span>
        <span>Hey ERP</span>
      </button>
    </div>
  );
}
