"""Phonetic, Tamil-to-Latin transliteration, and shopkeeper vocabulary helpers."""

from __future__ import annotations

import re
from difflib import SequenceMatcher

TAMIL_CHAR_RE = re.compile(r"[\u0B80-\u0BFF]")

# Tamil Unicode syllable / character transliteration table for cross-script customer matching
TAMIL_CONSONANTS = {
    "க": "k",
    "ங": "ng",
    "ச": "s",
    "ஞ": "nj",
    "ட": "t",
    "ண": "n",
    "த": "th",
    "ந": "n",
    "ன": "n",
    "ப": "p",
    "ம": "m",
    "ய": "y",
    "ர": "r",
    "ற": "r",
    "ல": "l",
    "ள": "l",
    "ழ": "zh",
    "வ": "v",
    "ஜ": "j",
    "ஷ": "sh",
    "ஸ": "s",
    "ஹ": "h",
}

TAMIL_VOWELS = {
    "அ": "a",
    "ஆ": "aa",
    "இ": "i",
    "ஈ": "ii",
    "உ": "u",
    "ஊ": "uu",
    "எ": "e",
    "ஏ": "ee",
    "ஐ": "ai",
    "ஒ": "o",
    "ஓ": "oo",
    "ஔ": "au",
}

TAMIL_VOWEL_SIGNS = {
    "ா": "aa",
    "ி": "i",
    "ீ": "ii",
    "ு": "u",
    "ூ": "uu",
    "ெ": "e",
    "ே": "ee",
    "ை": "ai",
    "ொ": "o",
    "ோ": "oo",
    "ௌ": "au",
    "்": "",  # virama suppresses inherent 'a'
}

# Common ASR misrecognitions in Indian kirana / small-business speech
BUILTIN_VOCABULARY_CORRECTIONS: dict[str, tuple[str, str]] = {
    "rise": ("rice", "product"),
    "petrole": ("petrol", "business_term"),
    "desel": ("diesel", "business_term"),
    "expence": ("expense", "business_term"),
    "expens": ("expense", "business_term"),
    "sails": ("sales", "business_term"),
    "kadan": ("credit (kadan)", "business_term"),
    "udhar": ("credit (udhaar)", "business_term"),
    "grocerys": ("groceries", "product"),
    "samaan": ("groceries (samaan)", "product"),
}


def tamil_to_phonetic(text: str) -> str:
    """Transliterate Tamil Unicode script into rough Latin phonetics for cross-script matching."""
    out: list[str] = []
    chars = list(text.strip())
    i = 0
    while i < len(chars):
        ch = chars[i]
        if ch in TAMIL_VOWELS:
            out.append(TAMIL_VOWELS[ch])
            i += 1
        elif ch in TAMIL_CONSONANTS:
            cons = TAMIL_CONSONANTS[ch]
            next_ch = chars[i + 1] if i + 1 < len(chars) else ""
            if next_ch in TAMIL_VOWEL_SIGNS:
                out.append(cons + TAMIL_VOWEL_SIGNS[next_ch])
                i += 2
            else:
                out.append(cons + "a")
                i += 1
        elif ch in TAMIL_VOWEL_SIGNS:
            out.append(TAMIL_VOWEL_SIGNS[ch])
            i += 1
        else:
            out.append(ch.lower())
            i += 1
    return "".join(out)


def phonetic_normalized(name: str) -> str:
    """Produce a normalized Indian-English phonetic form (e.g., Raghul/ராகுல் -> ragul)."""
    roman = tamil_to_phonetic(name) if TAMIL_CHAR_RE.search(name) else name.lower()
    roman = re.sub(r"[^a-z0-9\s]", "", roman)
    # Harmonize common Indian transliteration variants
    roman = roman.replace("ph", "f").replace("bh", "b").replace("dh", "d").replace("th", "t")
    roman = roman.replace("kh", "k").replace("gh", "g").replace("sh", "s").replace("zh", "l")
    roman = roman.replace("aa", "a").replace("ee", "i").replace("ii", "i").replace("oo", "u").replace("uu", "u")
    roman = re.sub(r"([a-z])\1+", r"\1", roman)
    # Tamil 'க' transliterates to 'k' while English 'Raghul' uses 'g'
    return roman.strip()


def consonant_skeleton(name: str) -> str:
    """Return consonant skeleton with soft velar/voiced equivalence (k/g -> k, v/w -> v)."""
    norm = phonetic_normalized(name)
    norm = norm.replace("g", "k").replace("w", "v").replace("z", "s").replace("c", "k")
    skel = re.sub(r"[aeiou\s]", "", norm)
    return skel or norm


def phonetic_similarity(a: str, b: str) -> float:
    """Combine normalized string similarity, phonetic similarity, and consonant skeleton match."""
    a_clean = re.sub(r"\s+", " ", a.strip().lower())
    b_clean = re.sub(r"\s+", " ", b.strip().lower())
    if not a_clean or not b_clean:
        return 0.0
    if a_clean == b_clean:
        return 1.0

    a_phon = phonetic_normalized(a_clean).replace("g", "k")
    b_phon = phonetic_normalized(b_clean).replace("g", "k")
    if a_phon == b_phon and len(a_phon) >= 3:
        return 0.96

    raw_ratio = SequenceMatcher(None, a_clean, b_clean).ratio()
    phon_ratio = SequenceMatcher(None, a_phon, b_phon).ratio()

    a_skel = consonant_skeleton(a_clean)
    b_skel = consonant_skeleton(b_clean)
    skel_ratio = SequenceMatcher(None, a_skel, b_skel).ratio()

    # Bonus for shared 2-char phonetic prefix (e.g. "Ragon" vs "Raghul" -> both start "rk")
    prefix_bonus = 0.08 if len(a_skel) >= 2 and len(b_skel) >= 2 and a_skel[:2] == b_skel[:2] else 0.0

    score = max(raw_ratio, 0.55 * phon_ratio + 0.45 * skel_ratio + prefix_bonus)
    return round(min(score, 0.99), 2)
