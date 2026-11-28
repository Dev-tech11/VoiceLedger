import type { LanguagePreference } from "../types/ledger";

export function label(
  lang: LanguagePreference,
  en: string,
  ta: string
): string {
  if (lang === "ta") return ta;
  if (lang === "en") return en;
  return `${en} · ${ta}`;
}
