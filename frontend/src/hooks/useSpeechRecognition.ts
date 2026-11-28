import { useCallback, useEffect, useRef, useState } from "react";

export type SpeechStatus = "idle" | "listening" | "stopped" | "error";
export type SpeechLang = "en-IN" | "ta-IN";

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string;
}

interface SpeechGrammarListLike {
  addFromString: (grammar: string, weight?: number) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  grammars?: SpeechGrammarListLike;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function getSpeechConstructor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function tryAttachContextualHints(
  rec: SpeechRecognitionInstance,
  customerNames: string[]
): void {
  if (typeof window === "undefined" || customerNames.length === 0) return;
  const w = window as unknown as {
    SpeechGrammarList?: new () => SpeechGrammarListLike;
    webkitSpeechGrammarList?: new () => SpeechGrammarListLike;
  };
  const GrammarCtor = w.SpeechGrammarList || w.webkitSpeechGrammarList;
  if (!GrammarCtor) return;
  try {
    const cleanTokens = customerNames
      .map((n) => n.replace(/[;|<>()[\]{}]/g, "").trim())
      .filter((n) => n.length >= 2 && n.length <= 30)
      .slice(0, 25);
    if (cleanTokens.length === 0) return;
    const grammar = `#JSGF V1.0; grammar customers; public <customer> = ${cleanTokens.join(" | ")} ;`;
    const list = new GrammarCtor();
    list.addFromString(grammar, 1);
    rec.grammars = list;
  } catch {
    // Ignore cleanly if browser exposes constructor without JSGF support
  }
}

function friendlySpeechError(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was denied. Allow mic access in your browser, or use Wispr Flow / typing below.";
    case "no-speech":
      return "No speech was heard. Tap Retry Mic and speak clearly, or dictate using Wispr Flow.";
    case "audio-capture":
      return "No microphone was found on this device. Use Wispr Flow or type directly below.";
    case "network":
      return "Browser speech recognition needs an internet connection. You can still use Wispr Flow or manual typing.";
    case "aborted":
      return "Listening stopped.";
    default:
      return `Microphone recognition error (${code}). You can retry or type/dictate with Wispr Flow.`;
  }
}

export function useSpeechRecognition(options: {
  initialLang?: SpeechLang;
  hintNames?: string[];
  onFinalText: (segment: string, meta?: { alternatives: string[]; confidence: number | null }) => void;
}) {
  const { initialLang = "en-IN", hintNames = [], onFinalText } = options;

  const [lang, setLang] = useState<SpeechLang>(initialLang);
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [interimText, setInterimText] = useState<string>("");
  const [alternatives, setAlternatives] = useState<string[]>([]);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [supported] = useState<boolean>(() => Boolean(getSpeechConstructor()));

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const onFinalTextRef = useRef(onFinalText);
  const hintNamesRef = useRef(hintNames);
  const userStoppedRef = useRef(false);
  const autoRestartCountRef = useRef(0);
  const lastCommittedRef = useRef<string>("");
  const lastCommittedTimeRef = useRef<number>(0);

  useEffect(() => {
    onFinalTextRef.current = onFinalText;
  }, [onFinalText]);

  useEffect(() => {
    hintNamesRef.current = hintNames;
  }, [hintNames]);

  const teardown = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // Ignore if already stopped
      }
      recognitionRef.current = null;
    }
  }, []);

  useEffect(() => () => teardown(), [teardown]);

  const startSession = useCallback(
    (activeLang: SpeechLang, isAutoResume: boolean) => {
      const Ctor = getSpeechConstructor();
      if (!Ctor) {
        setStatus("error");
        setError(
          "This browser does not support Web Speech microphone capture. Focus the text field below and use Wispr Flow or type directly."
        );
        return;
      }

      teardown();
      if (!isAutoResume) {
        userStoppedRef.current = false;
        autoRestartCountRef.current = 0;
        setAlternatives([]);
        setConfidence(null);
        setError(null);
      }
      setInterimText("");

      const rec = new Ctor();
      rec.lang = activeLang;
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 5;
      tryAttachContextualHints(rec, hintNamesRef.current);

      rec.onstart = () => {
        setStatus("listening");
        setError(null);
      };

      rec.onresult = (event) => {
        let interim = "";
        const finalizedSegments: string[] = [];
        const collectedAlts: string[] = [];
        let bestConf: number | null = null;

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const primary = result[0]?.transcript?.trim() || "";
          if (!primary) continue;

          if (result.isFinal) {
            const now = Date.now();
            const isDuplicate =
              primary.toLowerCase() === lastCommittedRef.current.toLowerCase() &&
              now - lastCommittedTimeRef.current < 1600;
            if (!isDuplicate) {
              lastCommittedRef.current = primary;
              lastCommittedTimeRef.current = now;
              finalizedSegments.push(primary);

              if (typeof result[0]?.confidence === "number" && result[0].confidence > 0) {
                bestConf = result[0].confidence;
              }
              for (let j = 1; j < result.length; j += 1) {
                const altText = result[j]?.transcript?.trim();
                if (altText && !collectedAlts.includes(altText)) {
                  collectedAlts.push(altText);
                }
              }
            }
          } else {
            interim = interim ? `${interim} ${primary}` : primary;
          }
        }

        setInterimText(interim);
        if (finalizedSegments.length > 0) {
          if (collectedAlts.length > 0) {
            setAlternatives((prev) => Array.from(new Set([...collectedAlts, ...prev])).slice(0, 5));
          }
          if (bestConf !== null) {
            setConfidence(bestConf);
          }
          onFinalTextRef.current(finalizedSegments.join(" "), {
            alternatives: collectedAlts,
            confidence: bestConf,
          });
        }
      };

      rec.onerror = (event) => {
        setInterimText("");
        if (event.error === "aborted" && userStoppedRef.current) {
          setStatus("stopped");
          return;
        }
        // On Android, no-speech can fire prematurely; stop cleanly rather than looping infinitely
        userStoppedRef.current = true;
        setStatus("error");
        setError(friendlySpeechError(event.error));
      };

      rec.onend = () => {
        setInterimText("");
        recognitionRef.current = null;
        if (!userStoppedRef.current && autoRestartCountRef.current < 1) {
          // Guard against premature single-utterance cutoffs on Android Chrome
          autoRestartCountRef.current += 1;
          setTimeout(() => {
            if (!userStoppedRef.current) {
              startSession(activeLang, true);
            }
          }, 180);
          return;
        }
        setStatus((prev) => (prev === "error" ? "error" : "stopped"));
      };

      recognitionRef.current = rec;
      try {
        rec.start();
        setStatus("listening");
      } catch (err) {
        setStatus("error");
        setError(
          err instanceof Error
            ? err.message
            : "Could not start microphone recognition. Please try again."
        );
      }
    },
    [teardown]
  );

  const start = useCallback(
    (overrideLang?: SpeechLang) => {
      startSession(overrideLang || lang, false);
    },
    [lang, startSession]
  );

  const stop = useCallback(() => {
    userStoppedRef.current = true;
    const rec = recognitionRef.current;
    setInterimText("");
    if (rec) {
      try {
        rec.stop();
      } catch {
        teardown();
      }
    }
    setStatus("stopped");
  }, [teardown]);

  const resetState = useCallback(() => {
    userStoppedRef.current = true;
    teardown();
    setInterimText("");
    setAlternatives([]);
    setConfidence(null);
    setError(null);
    setStatus("idle");
  }, [teardown]);

  return {
    supported,
    lang,
    setLang,
    status,
    interimText,
    alternatives,
    confidence,
    error,
    start,
    stop,
    resetState,
  };
}
