import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Eraser,
  HelpCircle,
  Keyboard,
  Mic,
  RotateCcw,
  Send,
  Square,
  Volume2,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { useSpeechRecognition, type SpeechLang } from "../hooks/useSpeechRecognition";
import type { InputSource } from "../types/ledger";
import { generateRequestId } from "../utils/format";

interface VoiceCapturePanelProps {
  variant?: "hero" | "card";
  onProcessed?: () => void;
}

export const VoiceCapturePanel: React.FC<VoiceCapturePanelProps> = ({
  variant = "hero",
  onProcessed,
}) => {
  const {
    navigate,
    customers,
    voiceTranscript,
    setVoiceTranscript,
    voiceInputSource,
    setVoiceInputSource,
    voiceAnswer,
    setVoiceAnswer,
    setReviewSession,
  } = useApp();

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [parseLang, setParseLang] = useState<"auto" | "en" | "ta">("auto");
  const [processing, setProcessing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [speakingAnswer, setSpeakingAnswer] = useState(false);

  const hintNames = useMemo(() => customers.map((c) => c.name), [customers]);

  const appendFinalSpeech = useCallback(
    (segment: string) => {
      setVoiceInputSource("browser_mic");
      setParseError(null);
      setVoiceTranscript(
        voiceTranscript.trim() ? `${voiceTranscript.trim()} ${segment}` : segment
      );
    },
    [setVoiceInputSource, setVoiceTranscript, voiceTranscript]
  );

  const speech = useSpeechRecognition({
    initialLang: "en-IN",
    hintNames,
    onFinalText: appendFinalSpeech,
  });

  const handleMicToggle = () => {
    setParseError(null);
    if (speech.status === "listening") {
      speech.stop();
    } else {
      speech.start();
    }
  };

  const handleLangSelect = (nextParse: "auto" | "en" | "ta", nextSpeech: SpeechLang) => {
    setParseLang(nextParse);
    speech.setLang(nextSpeech);
    if (speech.status === "listening") {
      speech.stop();
      setTimeout(() => speech.start(nextSpeech), 150);
    }
  };

  const focusWisprFlowBox = () => {
    setVoiceInputSource("wispr_flow");
    textareaRef.current?.focus();
  };

  const handleProcessTransaction = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (speech.status === "listening") {
      speech.stop();
    }

    const fullText = [voiceTranscript.trim(), speech.interimText.trim()]
      .filter(Boolean)
      .join(" ")
      .trim();

    if (!fullText) {
      setParseError(
        "Tap the microphone button to speak, or focus the text box and dictate with Wispr Flow."
      );
      textareaRef.current?.focus();
      return;
    }

    if (speech.interimText.trim()) {
      setVoiceTranscript(fullText);
    }

    setProcessing(true);
    setParseError(null);

    try {
      const result = await api.parseVoice(
        fullText,
        parseLang,
        voiceInputSource as InputSource,
        {
          alternatives: speech.alternatives,
          recognitionConfidence: speech.confidence,
        }
      );
      if (result.intent === "query" && result.answer) {
        setVoiceAnswer(result.answer);
        onProcessed?.();
      } else if (result.draft) {
        setVoiceAnswer(null);
        setReviewSession({
          transcript: result.transcript,
          correctedTranscript: result.corrected_transcript,
          alternatives: speech.alternatives,
          inputSource: voiceInputSource,
          language: result.detected_language,
          draft: result.draft,
          clientRequestId: generateRequestId(),
        });
        onProcessed?.();
        navigate("review");
      } else {
        setParseError(
          result.message || "Could not understand the transcript. Edit the text and try again."
        );
      }
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `${err.message} (Your transcript is preserved below.)`
          : "Processing failed. Your transcript is preserved below."
      );
    } finally {
      setProcessing(false);
    }
  };

  const speakAnswer = (textEn: string, textTa: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(parseLang === "ta" ? textTa : textEn);
    utter.lang = parseLang === "ta" ? "ta-IN" : "en-IN";
    utter.onstart = () => setSpeakingAnswer(true);
    utter.onend = () => setSpeakingAnswer(false);
    utter.onerror = () => setSpeakingAnswer(false);
    window.speechSynthesis.speak(utter);
  };

  const isHero = variant === "hero";
  const isListening = speech.status === "listening";

  const statusLabel = processing
    ? "Processing transaction..."
    : isListening
      ? `Listening (${speech.lang === "ta-IN" ? "தமிழ்" : "English IN"}) — speak clearly`
      : speech.status === "error"
        ? "Microphone attention needed"
        : speech.status === "stopped"
          ? "Recording stopped — review or Process Transaction"
          : "Tap the microphone to speak, or dictate with Wispr Flow";

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleProcessTransaction}
        className={
          isHero
            ? "rounded-2xl bg-forest text-white p-5 sm:p-6 shadow-card space-y-5"
            : "card-surface p-5 sm:p-6 space-y-5"
        }
      >
        {/* Top Voice Focal Area: Large Circular Mic + Status + Language Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              {isListening && (
                <span
                  aria-hidden="true"
                  className="absolute -inset-2 rounded-full bg-mint/30 animate-ping"
                />
              )}
              <button
                type="button"
                onClick={handleMicToggle}
                aria-label={isListening ? "Stop listening" : "Start voice recording"}
                className={`relative w-20 h-20 rounded-full flex items-center justify-center shadow-lg transition-transform active:scale-95 focus:outline-none focus:ring-4 ${
                  isListening
                    ? "bg-red-600 text-white focus:ring-red-300"
                    : isHero
                      ? "bg-white text-forest hover:bg-mint focus:ring-white/40"
                      : "bg-forest text-white hover:bg-forest-dark focus:ring-forest/30"
                }`}
              >
                {isListening ? (
                  <Square className="w-7 h-7 fill-current" />
                ) : (
                  <Mic className="w-8 h-8" />
                )}
              </button>
            </div>

            <div className="sm:hidden">
              <div className={`text-sm font-bold ${isHero ? "text-white" : "text-ink"}`}>
                {isListening ? "Listening..." : "Tap Mic to Speak"}
              </div>
              <div className={`text-xs mt-0.5 ${isHero ? "text-white/80" : "text-ink-muted"}`}>
                {speech.lang === "ta-IN" ? "தமிழ் (ta-IN)" : "English (en-IN)"}
              </div>
            </div>
          </div>

          <div className="flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${
                    isListening
                      ? "bg-red-500 text-white"
                      : processing
                        ? "bg-amber-400 text-ink"
                        : isHero
                          ? "bg-white/15 text-mint"
                          : "bg-mint text-forest"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isListening ? "bg-white" : "bg-emerald-400"
                    }`}
                  />
                  {processing
                    ? "Processing"
                    : isListening
                      ? "Listening"
                      : speech.status === "stopped"
                        ? "Stopped"
                        : speech.status === "error"
                          ? "Error"
                          : "Ready"}
                </span>
                <span className={`text-xs font-medium ${isHero ? "text-white/85" : "text-ink-muted"}`}>
                  {statusLabel}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Speech Language">
              <button
                type="button"
                onClick={() => handleLangSelect("auto", "en-IN")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors min-h-[36px] ${
                  parseLang === "auto" && speech.lang === "en-IN"
                    ? isHero
                      ? "bg-white text-forest border-white"
                      : "bg-forest text-white border-forest"
                    : isHero
                      ? "bg-white/10 text-white border-white/20 hover:bg-white/20"
                      : "bg-white text-ink-muted border-[#D4DBD6] hover:bg-ivory"
                }`}
              >
                English + Mixed (en-IN)
              </button>
              <button
                type="button"
                onClick={() => handleLangSelect("ta", "ta-IN")}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors min-h-[36px] ${
                  speech.lang === "ta-IN"
                    ? isHero
                      ? "bg-white text-forest border-white"
                      : "bg-forest text-white border-forest"
                    : isHero
                      ? "bg-white/10 text-white border-white/20 hover:bg-white/20"
                      : "bg-white text-ink-muted border-[#D4DBD6] hover:bg-ivory"
                }`}
              >
                தமிழ் (ta-IN)
              </button>

              {isListening && (
                <button
                  type="button"
                  onClick={speech.stop}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-600 text-white hover:bg-red-700 min-h-[36px] inline-flex items-center gap-1"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Stop</span>
                </button>
              )}

              {(speech.status === "stopped" || speech.status === "error") && (
                <button
                  type="button"
                  onClick={() => speech.start()}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] inline-flex items-center gap-1 border ${
                    isHero
                      ? "bg-white/15 text-white border-white/25 hover:bg-white/25"
                      : "bg-mint text-forest border-mint-border"
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry Mic</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {speech.error && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{speech.error}</span>
            </div>
            <button type="button" onClick={focusWisprFlowBox} className="font-bold underline shrink-0">
              Use Wispr Flow
            </button>
          </div>
        )}

        {/* Wispr Flow + Editable Transcript Box */}
        <div
          className={`rounded-2xl p-3.5 sm:p-4 space-y-2.5 ${
            isHero
              ? "bg-white text-ink border border-white/20"
              : "bg-ivory/60 text-ink border border-[#D4DBD6]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-forest flex items-center gap-1.5">
              <span>Wispr Flow &amp; Voice Transcript</span>
              <span className="font-normal text-ink-muted">
                · Recommended: focus box &amp; activate Wispr Flow
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={focusWisprFlowBox}
                className="px-2.5 py-1 rounded-lg bg-mint text-forest border border-mint-border text-[11px] font-semibold hover:bg-[#dceee4]"
              >
                Focus for Wispr Flow
              </button>
              <button
                type="button"
                onClick={() => setVoiceInputSource("manual")}
                className={`px-2 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 ${
                  voiceInputSource === "manual"
                    ? "bg-ivory border-[#B8C2BC] text-ink"
                    : "bg-white border-[#E4E7E1] text-ink-muted"
                }`}
              >
                <Keyboard className="w-3 h-3" />
                <span>Manual</span>
              </button>
            </div>
          </div>

          <textarea
            ref={textareaRef}
            id="voiceledger-transcript-input"
            rows={3}
            value={voiceTranscript}
            onChange={(e) => {
              setVoiceTranscript(e.target.value);
              setParseError(null);
            }}
            onPaste={() => setVoiceInputSource("manual")}
            placeholder='Tap mic above OR focus here and dictate with Wispr Flow: "Ravi bought 2 kg rice for 120 rupees", "ரவி 500 ரூபாய் கடன் வாங்கினார்."'
            className="w-full rounded-xl border border-[#CED7D1] bg-white p-3 text-sm sm:text-base text-ink placeholder:text-ink-muted/65 focus:border-forest focus:outline-none focus:ring-2 focus:ring-forest/20 leading-relaxed"
          />

          {speech.interimText && (
            <div className="rounded-lg bg-mint/70 border border-mint-border px-3 py-1.5 text-xs text-forest">
              <span className="font-semibold">Hearing: </span>
              <span>{speech.interimText}</span>
            </div>
          )}

          {/* Alternative hypotheses from SpeechRecognition */}
          {speech.alternatives.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-ink-muted font-medium">Did you say:</span>
              {speech.alternatives.slice(0, 3).map((alt) => (
                <button
                  key={alt}
                  type="button"
                  onClick={() => setVoiceTranscript(alt)}
                  className="rounded-full bg-ivory border border-[#D4DBD6] px-2.5 py-0.5 text-ink hover:bg-mint hover:border-mint-border"
                >
                  {alt}
                </button>
              ))}
            </div>
          )}

          {parseError && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{parseError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" disabled={processing} className="btn-primary px-5 py-2.5 text-sm shadow-sm">
                <Send className="w-4 h-4" />
                <span>{processing ? "Processing..." : "Process Transaction"}</span>
              </button>

              {(voiceTranscript || speech.interimText) && (
                <button
                  type="button"
                  onClick={() => {
                    setVoiceTranscript("");
                    setParseError(null);
                    setVoiceAnswer(null);
                    speech.resetState();
                  }}
                  className="btn-secondary py-2.5 px-3 text-xs text-ink-muted"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            <span className="text-[11px] text-ink-muted">
              Source:{" "}
              <strong className="text-ink">
                {voiceInputSource === "browser_mic"
                  ? "Device Microphone"
                  : voiceInputSource === "wispr_flow"
                    ? "Wispr Flow"
                    : "Manual / Pasted"}
              </strong>
            </span>
          </div>
        </div>
      </form>

      {voiceAnswer && (
        <div className="card-surface p-5 border-forest/30 bg-gradient-to-br from-white to-mint/40 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-forest">
              <HelpCircle className="w-4 h-4" />
              <span>Answer from Saved Records ({voiceAnswer.records_count} record(s))</span>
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
              className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline"
            >
              <span>Open Customer Credit Ledger</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
