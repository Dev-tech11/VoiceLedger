import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eraser,
  HelpCircle,
  Keyboard,
  Mic,
  MicOff,
  Send,
  Volume2,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { InputSource } from "../types/ledger";
import { generateRequestId } from "../utils/format";

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface SpeechRecognitionResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  }
}

const SAMPLE_PHRASES = [
  { label: "Sale (EN)", text: "Today sales 2000 rupees." },
  { label: "Expense (Tanglish)", text: "Innaiku 500 rupees petrol expense." },
  { label: "Credit (தமிழ்)", text: "ரவி 500 ரூபாய் கடன் வாங்கினார்." },
  { label: "Repayment (EN)", text: "Ravi paid back 200 rupees." },
  { label: "Ask Sales (EN)", text: "How much did I earn today?" },
  { label: "Ask Credit (தமிழ்)", text: "ரவி எவ்வளவு கடன் வாங்கியிருக்கிறார்?" },
];

export const VoiceAssistantPage: React.FC = () => {
  const {
    navigate,
    voiceTranscript,
    setVoiceTranscript,
    voiceInputSource,
    setVoiceInputSource,
    voiceAnswer,
    setVoiceAnswer,
    setReviewSession,
  } = useApp();

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const [language, setLanguage] = useState<"auto" | "en" | "ta">("auto");
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [micActive, setMicActive] = useState(false);
  const [micSupported, setMicSupported] = useState(false);
  const [speakingAnswer, setSpeakingAnswer] = useState(false);

  useEffect(() => {
    const supported =
      typeof window !== "undefined" &&
      Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
    setMicSupported(supported);
  }, []);

  const focusForWisprFlow = () => {
    setVoiceInputSource("wispr_flow");
    textareaRef.current?.focus();
  };

  const handleTranscriptChange = (next: string) => {
    setVoiceTranscript(next);
    setParseError(null);
  };

  const handlePaste = () => {
    // Distinguish pasted/manual entry cleanly unless user selects Wispr Flow
    setVoiceInputSource("manual");
  };

  const toggleBrowserMicFallback = () => {
    const SpeechCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechCtor) return;

    if (micActive && recognitionRef.current) {
      recognitionRef.current.stop();
      setMicActive(false);
      return;
    }

    const recognition = new SpeechCtor();
    recognition.lang = language === "ta" ? "ta-IN" : "en-IN";
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i += 1) {
        parts.push(event.results[i][0].transcript);
      }
      const spoken = parts.join(" ").trim();
      if (spoken) {
        setVoiceInputSource("browser_mic");
        setVoiceTranscript(
          voiceTranscript.trim() ? `${voiceTranscript.trim()} ${spoken}` : spoken
        );
      }
    };
    recognition.onerror = () => {
      setMicActive(false);
    };
    recognition.onend = () => {
      setMicActive(false);
    };

    recognitionRef.current = recognition;
    setMicActive(true);
    recognition.start();
  };

  const handleInterpret = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = voiceTranscript.trim();
    if (!cleaned) {
      setParseError("Please dictate with Wispr Flow or type/paste a transaction or question first.");
      textareaRef.current?.focus();
      return;
    }

    setParsing(true);
    setParseError(null);

    try {
      const result = await api.parseVoice(cleaned, language, voiceInputSource as InputSource);
      if (result.intent === "query" && result.answer) {
        setVoiceAnswer(result.answer);
      } else if (result.draft) {
        setVoiceAnswer(null);
        setReviewSession({
          transcript: result.transcript,
          inputSource: voiceInputSource,
          language: result.detected_language,
          draft: result.draft,
          clientRequestId: generateRequestId(),
        });
        navigate("review");
      } else {
        setParseError(result.message || "Could not interpret the transcript. Please edit and retry.");
      }
    } catch (err) {
      // Preserve transcript on parse failure!
      setParseError(
        err instanceof Error
          ? `${err.message} (Your transcript has been preserved below.)`
          : "Parsing failed. Your transcript has been preserved."
      );
    } finally {
      setParsing(false);
    }
  };

  const speakAnswer = (textEn: string, textTa: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(language === "ta" ? textTa : textEn);
    utter.lang = language === "ta" ? "ta-IN" : "en-IN";
    utter.onstart = () => setSpeakingAnswer(true);
    utter.onend = () => setSpeakingAnswer(false);
    utter.onerror = () => setSpeakingAnswer(false);
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-forest">
          Wispr Flow Voice Workspace
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">
          Voice Assistant · குரல் உதவியாளர்
        </h1>
        <p className="text-sm text-ink-muted mt-0.5">
          Tap the transcript box, activate Wispr Flow on your keyboard or desktop, and speak naturally.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Dictation Area */}
        <div className="lg:col-span-2 space-y-5">
          <form onSubmit={handleInterpret} className="card-surface p-5 sm:p-6 space-y-4">
            {/* Step-by-step Wispr Flow instructions */}
            <div className="rounded-xl bg-mint/80 border border-mint-border p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-forest flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>How to use Wispr Flow here</span>
                </div>
                <p className="text-xs text-ink-muted">
                  1. Focus the transcript field · 2. Activate Wispr Flow &amp; speak · 3. Tap{" "}
                  <strong>Interpret Transcript</strong> to review before saving.
                </p>
              </div>
              <button
                type="button"
                onClick={focusForWisprFlow}
                className="btn-mint text-xs py-2 px-3 shrink-0"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Focus Input Box</span>
              </button>
            </div>

            {/* Language Selector & Input Source Indicator */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5" role="group" aria-label="Language mode">
                {(
                  [
                    ["auto", "Auto (EN + தமிழ்)"],
                    ["en", "English"],
                    ["ta", "தமிழ்"],
                  ] as const
                ).map(([code, labelText]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLanguage(code)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors min-h-[36px] ${
                      language === code
                        ? "bg-forest text-white border-forest"
                        : "bg-white text-ink-muted border-[#D4DBD6] hover:bg-ivory"
                    }`}
                  >
                    {labelText}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-ink-muted">Entry mode:</span>
                <button
                  type="button"
                  onClick={() => setVoiceInputSource("wispr_flow")}
                  className={`px-2.5 py-1 rounded-md font-medium border ${
                    voiceInputSource === "wispr_flow"
                      ? "bg-mint border-mint-border text-forest"
                      : "bg-white border-[#D4DBD6] text-ink-muted"
                  }`}
                >
                  Wispr Flow
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceInputSource("manual")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium border ${
                    voiceInputSource === "manual"
                      ? "bg-ivory-muted border-[#C8CFC9] text-ink"
                      : "bg-white border-[#D4DBD6] text-ink-muted"
                  }`}
                >
                  <Keyboard className="w-3 h-3" />
                  <span>Manual / Paste</span>
                </button>
              </div>
            </div>

            {/* Standard Multiline Transcript Input (Compatible with Wispr Flow) */}
            <div>
              <label htmlFor="voice-transcript" className="sr-only">
                Voice transcript input
              </label>
              <textarea
                ref={textareaRef}
                id="voice-transcript"
                rows={5}
                value={voiceTranscript}
                onChange={(e) => handleTranscriptChange(e.target.value)}
                onPaste={handlePaste}
                placeholder={
                  language === "ta"
                    ? "இங்கே தட்டவும் அல்லது Wispr Flow மூலம் பேசவும்... எ.கா: ரவி 500 ரூபாய் கடன் வாங்கினார்."
                    : 'Tap here, activate Wispr Flow and speak...\nExamples:\n• "Today sales 2000 rupees."\n• "Innaiku 500 rupees petrol expense."\n• "ரவி 500 ரூபாய் கடன் வாங்கினார்."'
                }
                className="w-full rounded-2xl border-2 border-[#C8D3CC] bg-ivory/40 p-4 text-base text-ink placeholder:text-ink-muted/65 focus:border-forest focus:bg-white focus:outline-none focus:ring-4 focus:ring-forest/10 leading-relaxed"
              />
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-ink-muted">
                <span>
                  Source tagged as:{" "}
                  <strong className="text-ink">
                    {voiceInputSource === "wispr_flow"
                      ? "Wispr Flow Dictation"
                      : voiceInputSource === "browser_mic"
                        ? "Browser Mic Fallback"
                        : "Manual Typing / Paste"}
                  </strong>
                </span>
                <span>Transcript is preserved until you choose to clear it.</span>
              </div>
            </div>

            {parseError && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-900 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{parseError}</span>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={parsing}
                  className="btn-primary"
                >
                  <Send className="w-4 h-4" />
                  <span>{parsing ? "Interpreting..." : "Interpret Transcript"}</span>
                </button>

                {micSupported && (
                  <button
                    type="button"
                    onClick={toggleBrowserMicFallback}
                    className={`btn-secondary ${
                      micActive ? "border-red-300 bg-red-50 text-red-700" : ""
                    }`}
                    title="Optional browser SpeechRecognition fallback"
                  >
                    {micActive ? (
                      <>
                        <MicOff className="w-4 h-4" />
                        <span>Stop Browser Mic</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-4 h-4" />
                        <span>Browser Mic Fallback</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {voiceTranscript && (
                <button
                  type="button"
                  onClick={() => {
                    setVoiceTranscript("");
                    setParseError(null);
                    setVoiceAnswer(null);
                  }}
                  className="btn-secondary text-ink-muted"
                >
                  <Eraser className="w-4 h-4" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </form>

          {/* Voice-Based Answer Card (for Questions) */}
          {voiceAnswer && (
            <div className="card-surface p-5 sm:p-6 border-forest/30 bg-gradient-to-br from-white to-mint/40 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-forest">
                  <HelpCircle className="w-4 h-4" />
                  <span>Answer from Saved Database Records ({voiceAnswer.records_count} record(s))</span>
                </div>
                {typeof window !== "undefined" && "speechSynthesis" in window && (
                  <button
                    type="button"
                    onClick={() => speakAnswer(voiceAnswer.answer_en, voiceAnswer.answer_ta)}
                    className="btn-mint py-1.5 px-3 text-xs min-h-[36px]"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>{speakingAnswer ? "Speaking..." : "Speak Answer"}</span>
                  </button>
                )}
              </div>

              <p className="text-base font-semibold text-ink">{voiceAnswer.answer_en}</p>
              <p className="text-sm text-forest font-medium">{voiceAnswer.answer_ta}</p>

              {voiceAnswer.matched_customer_id && (
                <button
                  type="button"
                  onClick={() => navigate("ledger")}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest hover:underline pt-1"
                >
                  <span>Open Customer Credit Ledger</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Sample Phrases & Honest Guidance */}
        <div className="space-y-4">
          <div className="card-surface p-5 space-y-3">
            <h2 className="text-sm font-bold text-ink">Try Realistic Phrases</h2>
            <p className="text-xs text-ink-muted">
              Click any sample below to insert it into the transcript box for testing:
            </p>
            <div className="space-y-2">
              {SAMPLE_PHRASES.map((item) => (
                <button
                  key={item.text}
                  type="button"
                  onClick={() => {
                    setVoiceTranscript(item.text);
                    setVoiceInputSource("manual");
                    setParseError(null);
                  }}
                  className="w-full text-left rounded-xl border border-[#E4E7E1] bg-ivory/60 hover:bg-mint/60 hover:border-mint-border px-3.5 py-2.5 transition-colors"
                >
                  <div className="text-[11px] font-bold text-forest">{item.label}</div>
                  <div className="text-xs text-ink mt-0.5">{item.text}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="card-surface p-5 space-y-2 text-xs text-ink-muted">
            <h3 className="text-sm font-bold text-ink">Transparent Recognition Note</h3>
            <p>
              Wispr Flow inserts dictated text directly into the focused box above — no third-party
              API key or hidden cloud call is needed to parse transactions.
            </p>
            <p>
              Mixed Tamil-English speech recognition is never 100% perfect, so VoiceLedger always
              lets you review and edit every field before saving.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
