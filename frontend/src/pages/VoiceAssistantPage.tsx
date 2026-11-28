import React from "react";
import { VoiceCapturePanel } from "../components/VoiceCapturePanel";
import { useApp } from "../context/AppContext";

const SAMPLE_PHRASES = [
  { label: "Cash Sale (EN)", text: "Today sales 2000 rupees." },
  { label: "Partial Payment + Invoice", text: "Make invoice for Ravi sold groceries 1000 rupees, paid 400 cash." },
  { label: "Expense (Tanglish)", text: "Innaiku 500 rupees petrol expense." },
  { label: "Credit (தமிழ்)", text: "ரவி 500 ரூபாய் கடன் வாங்கினார்." },
  { label: "Repayment (EN)", text: "Ravi paid back 200 rupees." },
  { label: "Ask Sales (EN)", text: "How much did I earn today?" },
  { label: "Ask Credit (தமிழ்)", text: "ரவி எவ்வளவு கடன் வாங்கியிருக்கிறார்?" },
];

export const VoiceAssistantPage: React.FC = () => {
  const { setVoiceTranscript, setVoiceInputSource } = useApp();

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-forest">
          Mic &amp; Wispr Flow Workspace
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">
          Voice Assistant · குரல் உதவியாளர்
        </h1>
        <p className="text-sm text-ink-muted mt-0.5">
          Tap the circular microphone to speak directly, or focus the box and dictate with Wispr Flow.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <VoiceCapturePanel variant="card" />
        </div>

        <div className="space-y-4">
          <div className="card-surface p-5 space-y-3">
            <h2 className="text-sm font-bold text-ink">Try Realistic Phrases</h2>
            <p className="text-xs text-ink-muted">
              Tap any phrase to load it into the transcript field, then tap Process Transaction:
            </p>
            <div className="space-y-2">
              {SAMPLE_PHRASES.map((item) => (
                <button
                  key={item.text}
                  type="button"
                  onClick={() => {
                    setVoiceTranscript(item.text);
                    setVoiceInputSource("manual");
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
            <h3 className="text-sm font-bold text-ink">Truthful Recognition Guarantee</h3>
            <p>
              Both device microphone speech and Wispr Flow dictation go through the same editable
              review screen. VoiceLedger never auto-saves without your confirmation.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
