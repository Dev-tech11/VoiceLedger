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

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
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

function friendlySpeechError(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was denied. Allow mic access in your browser, or use Wispr Flow / typing below.";
    case "no-speech":
      return "No speech was heard. Tap Retry and speak clearly, or dictate using Wispr Flow.";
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
  onFinalText: (segment: string) => void;
}) {
  const { initialLang = "en-IN", onFinalText } = options;

  const [lang, setLang] = useState<SpeechLang>(initialLang);
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [interimText, setInterimText] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [supported] = useState<boolean>(() => Boolean(getSpeechConstructor()));

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const onFinalTextRef = useRef(onFinalText);
  const userStoppedRef = useRef(false);
  const lastCommittedRef = useRef<string>("");
  const lastCommittedTimeRef = useRef<number>(0);

  useEffect(() => {
    onFinalTextRef.current = onFinalText;
  }, [onFinalText]);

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

  const start = useCallback(
    (overrideLang?: SpeechLang) => {
      const Ctor = getSpeechConstructor();
      if (!Ctor) {
        setStatus("error");
        setError(
          "This browser does not support Web Speech microphone capture. Focus the text field below and use Wispr Flow or type directly."
        );
        return;
      }

      teardown();
      userStoppedRef.current = false;
      setError(null);
      setInterimText("");

      const activeLang = overrideLang || lang;
      const rec = new Ctor();
      rec.lang = activeLang;
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setStatus("listening");
        setError(null);
      };

      rec.onresult = (event) => {
        let interim = "";
        const finalizedSegments: string[] = [];

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript?.trim() || "";
          if (!text) continue;

          if (result.isFinal) {
            const now = Date.now();
            // Guard against Android Chrome duplicate final emission within 1.5s
            const isDuplicate =
              text.toLowerCase() === lastCommittedRef.current.toLowerCase() &&
              now - lastCommittedTimeRef.current < 1500;
            if (!isDuplicate) {
              lastCommittedRef.current = text;
              lastCommittedTimeRef.current = now;
              finalizedSegments.push(text);
            }
          } else {
            interim = interim ? `${interim} ${text}` : text;
          }
        }

        setInterimText(interim);
        if (finalizedSegments.length > 0) {
          onFinalTextRef.current(finalizedSegments.join(" "));
        }
      };

      rec.onerror = (event) => {
        setInterimText("");
        if (event.error === "aborted" && userStoppedRef.current) {
          setStatus("stopped");
          return;
        }
        setStatus("error");
        setError(friendlySpeechError(event.error));
      };

      rec.onend = () => {
        setInterimText("");
        recognitionRef.current = null;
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
    [lang, teardown]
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
    teardown();
    setInterimText("");
    setError(null);
    setStatus("idle");
  }, [teardown]);

  return {
    supported,
    lang,
    setLang,
    status,
    interimText,
    error,
    start,
    stop,
    resetState,
  };
}
