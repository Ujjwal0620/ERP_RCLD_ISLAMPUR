"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { capturePageContext, clearVoiceIds } from "@/lib/voice/dom-scanner";
import { executeAction, waitForRouteAndTarget } from "@/lib/voice/react-executor";
import { resolveRouteFromText } from "@/lib/voice/routes-catalog";
import { localFallbackInterpret } from "@/lib/voice/local-fallback";
import type { InterpretResponse, PendingConfirmation, VoiceAction } from "@/lib/voice/types";

type VoiceState = "IDLE" | "WAKE_STANDBY" | "SPEAKING" | "LISTENING" | "PROCESSING" | "EXECUTING" | "AWAITING_CONFIRMATION" | "PAUSED";

type LogItem = { id: string; text: string; kind: "ok" | "err" | "info" };

type VoiceContextValue = {
  state: VoiceState;
  isOpen: boolean;
  transcript: string;
  interimTranscript: string;
  lastReply: string;
  logs: LogItem[];
  pendingConfirmation: PendingConfirmation | null;
  wakeWordEnabled: boolean;
  whisperMode: boolean;
  ttsMuted: boolean;
  supportsSpeechRecognition: boolean;
  aiStatus: "checking" | "connected" | "missing_key" | "invalid_key" | "network_error" | "rate_limited";
  aiStatusMessage: string;
  openAndGreet: () => void;
  closeAssistant: (sayGoodbye?: boolean) => void;
  pause: () => void;
  resume: () => void;
  toggleWakeWord: () => void;
  toggleWhisperMode: () => void;
  toggleMute: () => void;
  confirmPending: () => void;
  cancelPending: () => void;
  submitTypedCommand: (text: string) => void;
};

const VoiceContext = createContext<VoiceContextValue | null>(null);

export function useVoiceAssistant() {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error("useVoiceAssistant must be used within VoiceAssistantProvider");
  return ctx;
}

type SpeechRecognitionAlternativeLike = { transcript: string; confidence: number };
type SpeechRecognitionResultLike = { isFinal: boolean; length: number; [index: number]: SpeechRecognitionAlternativeLike };
type SpeechRecognitionEventLike = { results: ArrayLike<SpeechRecognitionResultLike>; resultIndex: number };
type SpeechRecognitionErrorEventLike = { error: string };
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  }
}

const WAKE_PHRASES = ["hey erp", "hi erp", "hello erp", "hey e r p"];
const CONFIRM_WORDS = /\b(yes|confirm|proceed|do it|okay|ok|sure|haan|ha|kar do|karlo|theek hai)\b/i;
const CANCEL_WORDS = /\b(no|cancel|stop that|don't|dont|nahi|mat karo|na)\b/i;
const CLOSE_WORDS = /\b(close assistant|close voice|shut down|shutdown|exit|goodbye|bye|band karo|assistant close)\b/i;

function uid() { return Math.random().toString(36).slice(2, 9); }
function now() { return Date.now(); }

export function VoiceAssistantProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "/dashboard";
  const pathnameRef = useRef(pathname);
  useEffect(() => { pathnameRef.current = pathname; }, [pathname]);

  const [state, setState] = useState<VoiceState>("IDLE");
  const [isOpen, setIsOpen] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [lastReply, setLastReply] = useState("");
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);
  const [wakeWordEnabled, setWakeWordEnabled] = useState(false);
  const [whisperMode, setWhisperMode] = useState(false);
  const [ttsMuted, setTtsMuted] = useState(false);
  const [supportsSpeechRecognition, setSupportsSpeechRecognition] = useState(false);
  const [aiStatus, setAiStatus] = useState<"checking" | "connected" | "missing_key" | "invalid_key" | "network_error" | "rate_limited">("checking");
  const [aiStatusMessage, setAiStatusMessage] = useState("Checking AI connection...");

  const stateRef = useRef<VoiceState>("IDLE");
  const isOpenRef = useRef(false);
  const pendingRef = useRef<PendingConfirmation | null>(null);
  const isSpeakingRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const listenRestartTimerRef = useRef<number | null>(null);
  const ttsWatchdogRef = useRef<number | null>(null);
  const processingRef = useRef(false);
  const historyRef = useRef<Array<{ role: "user" | "assistant"; text: string }>>([]);
  const wakeWordEnabledRef = useRef(false);
  const whisperModeRef = useRef(false);
  const ttsMutedRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const lastSpeechAtRef = useRef(0);
  const sessionIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => { stateRef.current = state; }, [state]);
  useEffect(() => { isOpenRef.current = isOpen; }, [isOpen]);
  useEffect(() => { pendingRef.current = pendingConfirmation; }, [pendingConfirmation]);
  useEffect(() => { wakeWordEnabledRef.current = wakeWordEnabled; }, [wakeWordEnabled]);
  useEffect(() => { whisperModeRef.current = whisperMode; }, [whisperMode]);
  useEffect(() => { ttsMutedRef.current = ttsMuted; }, [ttsMuted]);

  useEffect(() => {
    mountedRef.current = true;
    const sr = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
    setSupportsSpeechRecognition(Boolean(sr));
    try {
      const w = window.localStorage.getItem("rcld.voice.wakeWord") === "1";
      const m = window.localStorage.getItem("rcld.voice.muted") === "1";
      const wh = window.localStorage.getItem("rcld.voice.whisper") === "1";
      setWakeWordEnabled(w); wakeWordEnabledRef.current = w;
      setTtsMuted(m); ttsMutedRef.current = m;
      const useWhisper = wh || !sr;
      setWhisperMode(useWhisper); whisperModeRef.current = useWhisper;
    } catch { /* ignore */ }
    return () => { mountedRef.current = false; };
  }, []);

  const pushLog = useCallback((text: string, kind: LogItem["kind"] = "info") => {
    setLogs((prev) => [{ id: uid(), text, kind }, ...prev].slice(0, 8));
  }, []);

  const setVoiceState = useCallback((next: VoiceState) => {
    stateRef.current = next;
    if (mountedRef.current) setState(next);
  }, []);

  const clearListenRestart = useCallback(() => {
    if (listenRestartTimerRef.current) { window.clearTimeout(listenRestartTimerRef.current); listenRestartTimerRef.current = null; }
  }, []);

  const clearTtsWatchdog = useCallback(() => {
    if (ttsWatchdogRef.current) { window.clearTimeout(ttsWatchdogRef.current); ttsWatchdogRef.current = null; }
  }, []);

  const stopRecognition = useCallback(() => {
    clearListenRestart();
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null; rec.onerror = null; rec.onend = null;
      try { rec.abort(); } catch { /* ignore */ }
      try { rec.stop(); } catch { /* ignore */ }
    }
  }, [clearListenRestart]);

  const stopMediaRecorder = useCallback(() => {
    const mr = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (mr && mr.state !== "inactive") {
      try { mr.stop(); } catch { /* ignore */ }
    }
    const stream = mediaStreamRef.current;
    mediaStreamRef.current = null;
    if (stream) stream.getTracks().forEach((t) => { try { t.stop(); } catch { /* ignore */ } });
  }, []);

  const stopSpeaking = useCallback(() => {
    clearTtsWatchdog();
    if (typeof window !== "undefined" && window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
    isSpeakingRef.current = false;
  }, [clearTtsWatchdog]);

  const hardStopAudio = useCallback(() => {
    stopRecognition();
    stopMediaRecorder();
    stopSpeaking();
  }, [stopRecognition, stopMediaRecorder, stopSpeaking]);

  const speak = useCallback(async (text: string, opts?: { onEnd?: () => void; allowMuted?: boolean }) => {
    const message = (text || "").trim();
    if (!message) { opts?.onEnd?.(); return; }
    setLastReply(message);
    if (ttsMutedRef.current && !opts?.allowMuted) { opts?.onEnd?.(); return; }
    if (typeof window === "undefined" || !window.speechSynthesis) { opts?.onEnd?.(); return; }

    stopRecognition();
    stopSpeaking();
    isSpeakingRef.current = true;
    setVoiceState("SPEAKING");

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTtsWatchdog();
        isSpeakingRef.current = false;
        resolve();
      };

      try {
        const utterance = new SpeechSynthesisUtterance(message);
        utterance.lang = "en-IN";
        utterance.rate = 1;
        utterance.pitch = 1;
        utterance.volume = 1;
        const voices = window.speechSynthesis.getVoices?.() || [];
        const preferred = voices.find((v) => /en[-_]IN/i.test(v.lang))
          || voices.find((v) => /en[-_](GB|US|AU)/i.test(v.lang) && /female|google|microsoft/i.test(v.name))
          || voices.find((v) => /^en/i.test(v.lang));
        if (preferred) utterance.voice = preferred;
        utterance.onend = finish;
        utterance.onerror = finish;
        ttsWatchdogRef.current = window.setTimeout(() => {
          try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
          finish();
        }, Math.max(4000, message.length * 95));
        window.speechSynthesis.speak(utterance);
      } catch {
        finish();
      }
    });

    opts?.onEnd?.();
  }, [clearTtsWatchdog, setVoiceState, stopRecognition, stopSpeaking]);

  const scheduleListen = useCallback((delay = 250) => {
    clearListenRestart();
    listenRestartTimerRef.current = window.setTimeout(() => {
      listenRestartTimerRef.current = null;
      if (!mountedRef.current) return;
      if (!isOpenRef.current && !wakeWordEnabledRef.current) return;
      if (processingRef.current) return;
      if (isSpeakingRef.current) return;
      const s = stateRef.current;
      if (s === "SPEAKING" || s === "PROCESSING" || s === "EXECUTING") return;
      // startListening is defined below via ref to avoid circular deps
      startListeningRef.current();
    }, delay);
  }, [clearListenRestart]);

  const startListeningRef = useRef<() => void>(() => {});
  const handleTranscriptRef = useRef<(text: string) => Promise<void>>(async () => {});
  const startWhisperCaptureRef = useRef<() => Promise<void>>(async () => {});

  const actuallyStartListening = useCallback(() => {
    if (typeof window === "undefined") return;
    if (processingRef.current || isSpeakingRef.current) return;
    if (!isOpenRef.current && !wakeWordEnabledRef.current) return;
    const s = stateRef.current;
    if (s === "SPEAKING" || s === "PROCESSING" || s === "EXECUTING") return;

    clearListenRestart();
    stopRecognition();

    if (whisperModeRef.current) {
      void startWhisperCaptureRef.current();
      return;
    }

    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      // fallback to whisper mode
      setWhisperMode(true); whisperModeRef.current = true;
      void startWhisperCaptureRef.current();
      return;
    }

    const rec = new SR();
    recognitionRef.current = rec;
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = "";
      let finalText = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result?.[0]?.transcript || "";
        if (result.isFinal) finalText += text;
        else interim += text;
      }
      if (interim) setInterimTranscript(interim.trim());
      if (finalText.trim()) {
        setInterimTranscript("");
        setTranscript(finalText.trim());
        lastSpeechAtRef.current = now();
        stopRecognition();
        void handleTranscriptRef.current(finalText.trim());
      }
    };

    rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
      const err = event.error || "unknown";
      if (err === "not-allowed" || err === "service-not-allowed") {
        setVoiceState("PAUSED");
        pushLog("Microphone permission denied. Allow mic access and press Resume.", "err");
        setLastReply("Microphone permission is blocked. Please allow microphone access.");
        return;
      }
      if (err === "no-speech" || err === "aborted") {
        // will restart onend
        return;
      }
      // network/audio-capture etc - restart with backoff
      console.warn("[voice] recognition error", err);
    };

    rec.onend = () => {
      if (recognitionRef.current === rec) recognitionRef.current = null;
      if (!mountedRef.current) return;
      if (processingRef.current || isSpeakingRef.current) return;
      if (!isOpenRef.current && !wakeWordEnabledRef.current) return;
      const s = stateRef.current;
      if (s === "SPEAKING" || s === "PROCESSING" || s === "EXECUTING" || s === "PAUSED") return;
      if (s === "AWAITING_CONFIRMATION") { scheduleListen(350); return; }
      scheduleListen(300);
    };

    try {
      setInterimTranscript("");
      setVoiceState(isOpenRef.current ? "LISTENING" : "WAKE_STANDBY");
      rec.start();
    } catch (e) {
      console.warn("[voice] start failed", e);
      scheduleListen(800);
    }
  }, [clearListenRestart, pushLog, scheduleListen, setVoiceState, stopRecognition]);

  startListeningRef.current = actuallyStartListening;

  const startWhisperCapture = useCallback(async () => {
    // Simple push-to-auto chunk: record ~5 seconds or until silence-ish by timeout.
    try {
      stopMediaRecorder();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      mediaRecorderRef.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      recorder.onerror = () => { /* ignore */ };
      recorder.onstop = async () => {
        const blob = new Blob(chunks, { type: mime || "audio/webm" });
        stopMediaRecorder();
        if (blob.size < 1200) { scheduleListen(400); return; }
        setVoiceState("PROCESSING");
        processingRef.current = true;
        try {
          const fd = new FormData();
          fd.append("audio", blob, "speech.webm");
          const res = await fetch("/api/voice/transcribe", { method: "POST", body: fd });
          const data = await res.json().catch(() => ({})) as { ok?: boolean; text?: string; error?: string };
          if (!res.ok || !data.ok) throw new Error(data.error || "Transcription failed");
          const text = (data.text || "").trim();
          if (text) {
            setTranscript(text);
            await handleTranscript(text);
            return;
          }
          pushLog("No speech detected.", "info");
        } catch (e) {
          console.error("[voice] whisper", e);
          pushLog("Voice transcription failed.", "err");
        } finally {
          processingRef.current = false;
          if (isOpenRef.current && stateRef.current !== "PAUSED") scheduleListen(350);
        }
      };
      setVoiceState(isOpenRef.current ? "LISTENING" : "WAKE_STANDBY");
      recorder.start();
      // stop after 6 seconds for a turn
      window.setTimeout(() => {
        if (mediaRecorderRef.current === recorder && recorder.state === "recording") {
          try { recorder.stop(); } catch { /* ignore */ }
        }
      }, 6000);
    } catch (e) {
      console.error("[voice] mic capture", e);
      setVoiceState("PAUSED");
      pushLog("Microphone access failed. Allow mic and press Resume.", "err");
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pushLog, scheduleListen, setVoiceState, stopMediaRecorder]);

  const runActions = useCallback(async (actions: VoiceAction[], source: "direct" | "confirmed") => {
    if (!actions.length) return;
    setVoiceState("EXECUTING");
    let context = capturePageContext(pathnameRef.current);
    for (let i = 0; i < actions.length; i++) {
      const action = actions[i];
      if (action.type === "noop") continue;
      if (action.type === "confirm_pending") {
        const pending = pendingRef.current;
        if (!pending) { pushLog("Nothing to confirm.", "info"); continue; }
        setPendingConfirmation(null); pendingRef.current = null;
        await runActions(pending.actionsToRun, "confirmed");
        context = capturePageContext(pathnameRef.current);
        continue;
      }
      if (action.type === "cancel_pending") {
        setPendingConfirmation(null); pendingRef.current = null;
        pushLog("Cancelled pending action.", "info");
        continue;
      }
      if (action.type === "end_session") {
        await closeAssistantInternal(true);
        return;
      }
      if (action.type === "navigate") {
        pushLog(`Navigate → ${action.path}`, "info");
        if (pathnameRef.current !== action.path) {
          router.push(action.path);
          const nextAction = actions[i + 1];
          const waited = await waitForRouteAndTarget(action.path, nextAction, () => pathnameRef.current);
          context = waited || capturePageContext(pathnameRef.current);
        } else {
          context = capturePageContext(pathnameRef.current);
        }
        continue;
      }

      if (action.type === "open_entity") {
        pushLog(`Resolve ${action.entityType}: ${action.query}`, "info");
        try {
          const res = await fetch("/api/voice/resolve-entity", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ entityType: action.entityType, query: action.query }),
          });
          const data = await res.json().catch(() => ({})) as { ok?: boolean; path?: string; label?: string; error?: string };
          if (!res.ok || !data.ok || !data.path) {
            pushLog(data.error || "Could not find that record.", "err");
            await speakDoneAndListen(data.error || "I could not find that record.");
            return;
          }
          router.push(data.path);
          const nextAction = actions[i + 1];
          const waited = await waitForRouteAndTarget(data.path.split("?")[0], nextAction, () => pathnameRef.current);
          context = waited || capturePageContext(pathnameRef.current);
          pushLog(`Opened ${data.label || action.query}`, "ok");
        } catch (e) {
          console.error("[voice] resolve entity", e);
          pushLog("Could not resolve that record.", "err");
          await speakDoneAndListen("I could not resolve that record right now.");
          return;
        }
        continue;
      }

      // Client-side safety gate for dangerous clicks
      if (action.type === "click_element" && source !== "confirmed") {
        const fresh = capturePageContext(pathnameRef.current);
        const target = fresh.actions.find((a) => a.voiceId === action.targetId) || fresh.actions.find((a) => a.text.toLowerCase().includes((action.elementHint || "").toLowerCase()));
        const isDanger = target?.isDestructiveOrSubmit || /save|submit|delete|remove|create|update|confirm|pay|collect|drop|archive|approve|shift/i.test(action.elementHint || "");
        if (isDanger) {
          const summary = `I can ${action.elementHint || "perform this action"} on this screen.`;
          const pending: PendingConfirmation = { summary, actionsToRun: [action, ...actions.slice(i + 1)] };
          setPendingConfirmation(pending); pendingRef.current = pending;
          setVoiceState("AWAITING_CONFIRMATION");
          pushLog(`Confirmation needed: ${action.elementHint || "action"}`, "info");
          await speak(`${summary} Should I proceed? Say Yes to confirm or No to cancel.`, { onEnd: () => scheduleListen(250) });
          return;
        }
      }

      const result = await executeAction(action, context);
      if (result.ok) pushLog(`✓ ${result.message}`, "ok");
      else pushLog(`• ${result.message}`, "err");
      // refresh context after DOM changes
      await new Promise((r) => setTimeout(r, 120));
      context = capturePageContext(pathnameRef.current);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pushLog, router, scheduleListen, setVoiceState, speak]);

  const handleTranscript = useCallback(async (text: string) => {
    const cleaned = text.trim();
    if (!cleaned) { scheduleListen(250); return; }

    // Wake word when not open
    if (!isOpenRef.current) {
      const lower = cleaned.toLowerCase();
      if (WAKE_PHRASES.some((p) => lower.includes(p))) {
        openAndGreetInternal();
      } else {
        scheduleListen(300);
      }
      return;
    }

    // local close shortcut
    if (CLOSE_WORDS.test(cleaned)) {
      await closeAssistantInternal(true);
      return;
    }

    // local confirmation shortcut when pending
    if (pendingRef.current) {
      if (CONFIRM_WORDS.test(cleaned)) {
        const pending = pendingRef.current;
        setPendingConfirmation(null); pendingRef.current = null;
        pushLog("Confirmed.", "ok");
        await speak("Confirmed.", { onEnd: async () => {
          processingRef.current = true;
          try { await runActions(pending.actionsToRun, "confirmed"); } finally { processingRef.current = false; }
          if (isOpenRef.current && stateRef.current !== "PAUSED") { await speakDoneAndListen("Done."); }
        }});
        return;
      }
      if (CANCEL_WORDS.test(cleaned)) {
        setPendingConfirmation(null); pendingRef.current = null;
        pushLog("Cancelled.", "info");
        await speak("Cancelled.", { onEnd: () => scheduleListen(250) });
        return;
      }
    }

    const lower = cleaned.toLowerCase();

    // If already on a student profile, "open fee ledger / collect fee" should go to fees tab.
    if (/\b(open\s+)?(fee\s+ledger|collect\s+fee|fee\s+entry|fees?\s+tab)\b/i.test(lower) && !/\b(of|for)\b.+/.test(lower)) {
      const m = pathnameRef.current.match(/^\/dashboard\/students\/([^/]+)$/);
      if (m) {
        processingRef.current = true;
        setVoiceState("EXECUTING");
        try {
          const path = `/dashboard/students/${m[1]}?tab=fees`;
          pushLog(`Navigate → ${path}`, "info");
          router.push(path);
          historyRef.current = [...historyRef.current, { role: "user" as const, text: cleaned }, { role: "assistant" as const, text: "Opened fee ledger." }].slice(-6);
          await speakDoneAndListen("Opened fee ledger.");
        } finally { processingRef.current = false; }
        return;
      }
    }

    // local quick navigation fallback (works even if Groq fails later)
    const navMatch = lower.match(/\b(open|go to|show|take me to)\b\s+(.+)/i);
    if (navMatch) {
      const maybePath = resolveRouteFromText(navMatch[2]);
      if (maybePath && !/\b(and|then|set|fill|type|select|click|submit|save|delete|search|ledger|profile)\b/i.test(lower)) {
        // simple navigation
        processingRef.current = true;
        setVoiceState("EXECUTING");
        try {
          pushLog(`Navigate → ${maybePath}`, "info");
          if (pathnameRef.current !== maybePath) router.push(maybePath);
          historyRef.current = [...historyRef.current, { role: "user" as const, text: cleaned }, { role: "assistant" as const, text: `Opened ${navMatch[2].trim()}.` }].slice(-6);
          await speakDoneAndListen(`Opened ${navMatch[2].trim()}.`);
        } finally { processingRef.current = false; }
        return;
      }
    }

    processingRef.current = true;
    setVoiceState("PROCESSING");
    try {
      // Clear stale voice ids so next scan is fresh after actions
      clearVoiceIds();
      const freshContext = capturePageContext(pathnameRef.current);

      console.log("[Hey ERP] 🎙️ User Command:", cleaned);
      console.log("[Hey ERP] 📋 Active Page & Controls:", {
        pathname: pathnameRef.current,
        activeModal: freshContext.activeModal,
        fieldCount: freshContext.fields.length,
        fields: freshContext.fields.map((f) => `${f.voiceId}:${f.label}(${f.type}${f.disabled ? ",disabled" : ""})=${f.currentValue || ""}`),
        buttonCount: freshContext.actions.length,
      });

      const payload = {
        transcript: cleaned,
        pathname: pathnameRef.current,
        pageContext: freshContext,
        pendingConfirmation: pendingRef.current,
        history: historyRef.current.slice(-6),
      };
      const res = await fetch("/api/voice/interpret", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({})) as Partial<InterpretResponse> & { ok?: boolean; error?: string; errorCode?: string; spokenReply?: string; modelUsed?: string; source?: string };

      let reply = (data.spokenReply || "Done.").trim();
      let actions = Array.isArray(data.actions) ? data.actions as VoiceAction[] : [];
      let requiresConfirmation = (data.requiresConfirmation as PendingConfirmation | null | undefined) || null;

      if (!res.ok || !data.ok) {
        const msg = (data.spokenReply || data.error || "I could not process that. Please try again.").trim();
        if (data.errorCode === "MISSING_API_KEY" || data.errorCode === "INVALID_API_KEY") {
          setAiStatus(data.errorCode === "MISSING_API_KEY" ? "missing_key" : "invalid_key");
          setAiStatusMessage(msg);
          pushLog(msg, "err");
          await speakDoneAndListen(msg);
          return;
        }
        console.warn("[Hey ERP] ⚠️ AI unavailable, trying local fallback", { status: res.status, errorCode: data.errorCode, msg });
        const local = localFallbackInterpret(cleaned, freshContext);
        if (local) {
          reply = local.spokenReply;
          actions = local.actions;
          requiresConfirmation = null;
          console.log("[Hey ERP] 🧠 Local Fallback Plan:", local);
        } else {
          pushLog(msg, "err");
          await speakDoneAndListen(msg);
          return;
        }
      } else {
        console.log("[Hey ERP] 🧠 AI Plan:", { model: data.modelUsed, spokenReply: reply, actions, requiresConfirmation });
        // If model returned noop but command is actionable, try local fallback.
        const onlyNoop = actions.length === 0 || (actions.length === 1 && actions[0].type === "noop");
        if (onlyNoop) {
          const local = localFallbackInterpret(cleaned, freshContext);
          if (local && local.actions.length && !(local.actions.length === 1 && local.actions[0].type === "noop")) {
            console.log("[Hey ERP] 🧠 Local Fallback upgraded noop:", local);
            reply = local.spokenReply;
            actions = local.actions;
          }
        }
      }

      historyRef.current = [...historyRef.current, { role: "user" as const, text: cleaned }, { role: "assistant" as const, text: reply }].slice(-6);

      if (requiresConfirmation && requiresConfirmation.actionsToRun?.length) {
        setPendingConfirmation(requiresConfirmation);
        pendingRef.current = requiresConfirmation;
        setVoiceState("AWAITING_CONFIRMATION");
        pushLog(`Confirmation: ${requiresConfirmation.summary}`, "info");
        await speak(reply || `${requiresConfirmation.summary} Should I proceed? Say Yes to confirm or No to cancel.`, { onEnd: () => scheduleListen(250) });
        return;
      }

      if (actions.length === 0 || (actions.length === 1 && actions[0].type === "noop")) {
        await speakDoneAndListen(reply);
        return;
      }

      // Speak reply after executing? better speak before listening resume; execute then speak.
      // For navigation-first actions, execute then speak.
      const hasEnd = actions.some((a) => a.type === "end_session");
      if (hasEnd) {
        await speak(reply || "Goodbye Master.", { onEnd: () => {} });
        await closeAssistantInternal(false);
        return;
      }

      await runActions(actions, "direct");
      // if runActions entered confirmation, it already spoke.
      if (pendingRef.current) return;
      if (!isOpenRef.current) return;
      await speakDoneAndListen(reply);
    } catch (e) {
      console.error("[voice] handleTranscript", e);
      await speakDoneAndListen("Sorry, something went wrong. Please try again.");
    } finally {
      processingRef.current = false;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runActions, scheduleListen, speak, setVoiceState, pushLog, router]);

  const speakDoneAndListen = useCallback(async (text: string) => {
    await speak(text, {
      onEnd: () => {
        if (!mountedRef.current) return;
        if (!isOpenRef.current) {
          if (wakeWordEnabledRef.current) { setVoiceState("WAKE_STANDBY"); scheduleListen(350); }
          else setVoiceState("IDLE");
          return;
        }
        if (pendingRef.current) setVoiceState("AWAITING_CONFIRMATION");
        else setVoiceState("LISTENING");
        scheduleListen(280);
      },
    });
  }, [scheduleListen, setVoiceState, speak]);

  const checkHealth = useCallback(async () => {
    setAiStatus("checking");
    setAiStatusMessage("Checking AI connection...");
    try {
      const res = await fetch("/api/voice/health", { method: "GET", cache: "no-store" });
      const data = await res.json().catch(() => ({})) as { ok?: boolean; status?: string; message?: string };
      const status = (data.status as VoiceContextValue["aiStatus"]) || (res.status === 401 ? "network_error" : "network_error");
      if (data.ok) {
        setAiStatus("connected");
        setAiStatusMessage(data.message || "Groq is connected.");
      } else {
        setAiStatus(status === "missing_key" || status === "invalid_key" || status === "rate_limited" ? status : "network_error");
        setAiStatusMessage(data.message || "AI connection check failed.");
      }
    } catch {
      setAiStatus("network_error");
      setAiStatusMessage("Could not check AI connection.");
    }
  }, []);

  const openAndGreetInternal = useCallback(() => {
    sessionIdRef.current += 1;
    setIsOpen(true); isOpenRef.current = true;
    setPendingConfirmation(null); pendingRef.current = null;
    setInterimTranscript(""); setTranscript("");
    pushLog("Voice assistant opened.", "info");
    void checkHealth();
    void speak("Hello Master, how may I help you?", {
      onEnd: () => {
        if (!isOpenRef.current) return;
        setVoiceState("LISTENING");
        scheduleListen(250);
      },
    });
  }, [checkHealth, pushLog, scheduleListen, setVoiceState, speak]);

  const closeAssistantInternal = useCallback(async (sayGoodbye: boolean) => {
    sessionIdRef.current += 1;
    const wasOpen = isOpenRef.current;
    setIsOpen(false); isOpenRef.current = false;
    setPendingConfirmation(null); pendingRef.current = null;
    setInterimTranscript("");
    clearListenRestart();
    hardStopAudio();
    processingRef.current = false;
    if (sayGoodbye && wasOpen) {
      await speak("Goodbye Master.", { onEnd: () => {} });
    }
    if (wakeWordEnabledRef.current) {
      setVoiceState("WAKE_STANDBY");
      scheduleListen(500);
    } else {
      setVoiceState("IDLE");
    }
  }, [clearListenRestart, hardStopAudio, scheduleListen, setVoiceState, speak]);

  // keep refs in sync for recognition callbacks
  startListeningRef.current = actuallyStartListening;
  handleTranscriptRef.current = handleTranscript;
  startWhisperCaptureRef.current = startWhisperCapture;

  // public API
  const openAndGreet = useCallback(() => { openAndGreetInternal(); }, [openAndGreetInternal]);
  const closeAssistant = useCallback((sayGoodbye = true) => { void closeAssistantInternal(sayGoodbye); }, [closeAssistantInternal]);

  const pause = useCallback(() => {
    clearListenRestart();
    hardStopAudio();
    processingRef.current = false;
    setVoiceState("PAUSED");
    pushLog("Paused.", "info");
  }, [clearListenRestart, hardStopAudio, pushLog, setVoiceState]);

  const resume = useCallback(() => {
    if (!isOpenRef.current) { openAndGreetInternal(); return; }
    pushLog("Resumed.", "info");
    setVoiceState("LISTENING");
    scheduleListen(100);
  }, [openAndGreetInternal, pushLog, scheduleListen, setVoiceState]);

  const toggleWakeWord = useCallback(() => {
    setWakeWordEnabled((v) => {
      const next = !v;
      wakeWordEnabledRef.current = next;
      try { window.localStorage.setItem("rcld.voice.wakeWord", next ? "1" : "0"); } catch { /* ignore */ }
      if (next && !isOpenRef.current && stateRef.current === "IDLE") {
        setVoiceState("WAKE_STANDBY");
        scheduleListen(400);
      }
      if (!next && !isOpenRef.current) {
        hardStopAudio();
        setVoiceState("IDLE");
      }
      return next;
    });
  }, [hardStopAudio, scheduleListen, setVoiceState]);

  const toggleWhisperMode = useCallback(() => {
    setWhisperMode((v) => {
      const next = !v;
      whisperModeRef.current = next;
      try { window.localStorage.setItem("rcld.voice.whisper", next ? "1" : "0"); } catch { /* ignore */ }
      if (isOpenRef.current) { hardStopAudio(); scheduleListen(200); }
      return next;
    });
  }, [hardStopAudio, scheduleListen]);

  const toggleMute = useCallback(() => {
    setTtsMuted((v) => {
      const next = !v;
      ttsMutedRef.current = next;
      try { window.localStorage.setItem("rcld.voice.muted", next ? "1" : "0"); } catch { /* ignore */ }
      if (next) stopSpeaking();
      return next;
    });
  }, [stopSpeaking]);

  const confirmPending = useCallback(() => {
    const pending = pendingRef.current;
    if (!pending) return;
    setPendingConfirmation(null); pendingRef.current = null;
    void (async () => {
      processingRef.current = true;
      try {
        await runActions(pending.actionsToRun, "confirmed");
        if (isOpenRef.current && !pendingRef.current) await speakDoneAndListen("Done.");
      } finally { processingRef.current = false; }
    })();
  }, [runActions, speakDoneAndListen]);

  const cancelPending = useCallback(() => {
    setPendingConfirmation(null); pendingRef.current = null;
    void speakDoneAndListen("Cancelled.");
  }, [speakDoneAndListen]);

  const submitTypedCommand = useCallback((text: string) => {
    const t = text.trim();
    if (!t) return;
    setTranscript(t);
    if (!isOpenRef.current) { setIsOpen(true); isOpenRef.current = true; }
    void handleTranscript(t);
  }, [handleTranscript]);

  // Wake word standby bootstrap
  useEffect(() => {
    if (wakeWordEnabled && !isOpen && state === "IDLE") {
      setVoiceState("WAKE_STANDBY");
      scheduleListen(500);
    }
  }, [wakeWordEnabled, isOpen, state, scheduleListen, setVoiceState]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      mountedRef.current = false;
      clearListenRestart();
      hardStopAudio();
    };
  }, [clearListenRestart, hardStopAudio]);

  const value = useMemo<VoiceContextValue>(() => ({
    state, isOpen, transcript, interimTranscript, lastReply, logs, pendingConfirmation,
    wakeWordEnabled, whisperMode, ttsMuted, supportsSpeechRecognition, aiStatus, aiStatusMessage,
    openAndGreet, closeAssistant, pause, resume, toggleWakeWord, toggleWhisperMode, toggleMute,
    confirmPending, cancelPending, submitTypedCommand,
  }), [state, isOpen, transcript, interimTranscript, lastReply, logs, pendingConfirmation, wakeWordEnabled, whisperMode, ttsMuted, supportsSpeechRecognition, aiStatus, aiStatusMessage, openAndGreet, closeAssistant, pause, resume, toggleWakeWord, toggleWhisperMode, toggleMute, confirmPending, cancelPending, submitTypedCommand]);

  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}
