"""Transparent, deterministic bilingual (English / Tamil / Tanglish) voice transcript parser.

Supports:
- Currency-prioritized amount extraction (ignoring numeric and spoken quantities like '2 kg' or 'இரண்டு கிலோ')
- Colloquial Tamil/Tanglish currency & cash sale phrases (ரூபாய், ரூபா, ரூபீஸ், ருபீஸ், வாங்கிட்டு, கையில் கொடுத்தார், காசு கொடுத்தார்)
- Indian number formats (lakhs, thousands, spoken English & Tamil numbers)
- Partial-payment sales and invoice requests
- Ambiguity detection (e.g., 'Ravi 200 rupees' asks for clarification instead of guessing)
- Phonetic & Tamil-English cross-script customer suggestions, speech alternatives, and confirmed aliases
"""

from __future__ import annotations

import re
from datetime import date, timedelta
from typing import Iterable, Optional

from app.phonetics import (
    BUILTIN_VOCABULARY_CORRECTIONS,
    TAMIL_CHAR_RE,
    phonetic_similarity,
)
from app.schemas import (
    CorrectionSuggestion,
    CustomerSuggestion,
    ParsedTransactionDraft,
    VoiceParseResponse,
)

LATIN_CHAR_RE = re.compile(r"[A-Za-z]")
ISO_DATE_RE = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
DMY_DATE_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b")

# Quantity phrases (digits OR spoken English/Tamil words + unit) must NOT be misread as ₹ amounts
QUANTITY_NUMBER_WORD_PATTERN = (
    r"(?:"
    r"[0-9]+(?:\.[0-9]+)?|"
    r"one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|quarter|"
    r"ஒரு|ஒன்று|இரண்டு|ரெண்டு|மூன்று|மூணு|நான்கு|நாலு|ஐந்து|அஞ்சு|ஆறு|ஏழு|எட்டு|ஒன்பது|பத்து|அரை|கால்|முக்கால்"
    r")"
)
QUANTITY_UNIT_PATTERN = (
    r"(?:"
    r"kgs?|kilograms?|gms?|grams?|ltrs?|litres?|liters?|ml|pcs?|pieces?|packs?|packets?|"
    r"bags?|boxes?|dozens?|bottles?|items?|units?|"
    r"கிலோ|கிராம்|லிட்டர்|பாக்கெட்|பீஸ்|பீஸ்கள்|டஜன்|பாட்டில்"
    r")"
)
QUANTITY_UNIT_RE = re.compile(
    rf"(?<![A-Za-z0-9\u0B80-\u0BFF])({QUANTITY_NUMBER_WORD_PATTERN})\s*({QUANTITY_UNIT_PATTERN})(?![A-Za-z\u0B80-\u0BFF])",
    flags=re.IGNORECASE,
)

ENGLISH_UNITS = {
    "zero": 0,
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
    "thirteen": 13,
    "fourteen": 14,
    "fifteen": 15,
    "sixteen": 16,
    "seventeen": 17,
    "eighteen": 18,
    "nineteen": 19,
    "twenty": 20,
    "thirty": 30,
    "forty": 40,
    "fifty": 50,
    "sixty": 60,
    "seventy": 70,
    "eighty": 80,
    "ninety": 90,
}

ENGLISH_SCALES = {
    "hundred": 100,
    "thousand": 1000,
    "lakh": 100000,
    "lakhs": 100000,
    "lac": 100000,
    "lacs": 100000,
}

TAMIL_COMPOUND_NUMBERS = {
    "நூறு": 100,
    "இருநூறு": 200,
    "முன்னூறு": 300,
    "நானூறு": 400,
    "ஐநூறு": 500,
    "ஆறுநூறு": 600,
    "ஏழுநூறு": 700,
    "எண்ணூறு": 800,
    "தொள்ளாயிரம்": 900,
    "ஆயிரம்": 1000,
    "ஆயிரத்து": 1000,
    "இரண்டாயிரம்": 2000,
    "இரண்டாயிரத்து": 2000,
    "மூவாயிரம்": 3000,
    "மூவாயிரத்து": 3000,
    "நாலாயிரம்": 4000,
    "நான்காயிரம்": 4000,
    "ஐயாயிரம்": 5000,
    "ஐயாயிரத்து": 5000,
    "ஆறாயிரம்": 6000,
    "ஏழாயிரம்": 7000,
    "எட்டாயிரம்": 8000,
    "ஒன்பதாயிரம்": 9000,
    "பத்தாயிரம்": 10000,
    "இருபதாயிரம்": 20000,
    "முப்பதாயிரம்": 30000,
    "நாற்பதாயிரம்": 40000,
    "ஐம்பதாயிரம்": 50000,
    "லட்சம்": 100000,
    "இலட்சம்": 100000,
}

TAMIL_SMALL_UNITS = {
    "ஒரு": 1,
    "ஒன்று": 1,
    "இரண்டு": 2,
    "ரெண்டு": 2,
    "மூன்று": 3,
    "மூணு": 3,
    "நான்கு": 4,
    "நாலு": 4,
    "ஐந்து": 5,
    "அஞ்சு": 5,
    "ஆறு": 6,
    "ஏழு": 7,
    "எட்டு": 8,
    "ஒன்பது": 9,
    "பத்து": 10,
    "இருபது": 20,
    "முப்பது": 30,
    "நாற்பது": 40,
    "ஐம்பது": 50,
}

CURRENCY_SUFFIX_PATTERN = (
    r"(?:/-|rupees?\b|rs\.?\b|inr\b|roobai\b|rubai\b|rupay\b|"
    r"ரூபாய்க்கு|ரூபாய்|ரூபீஸ்|ருபீஸ்|ரூபா|ருபா|ரூ(?![\u0B80-\u0BFF])|காசு)"
)

TANGLISH_MARKERS = {
    "innaiku",
    "iniku",
    "nethu",
    "naalai",
    "kadan",
    "selavu",
    "varavu",
    "virpanai",
    "viyabaram",
    "vaanginar",
    "vanginar",
    "vaangittu",
    "vangittu",
    "kuduthen",
    "kuduthar",
    "kaiyil",
    "kaasu",
    "thiruppi",
    "evvalavu",
    "evlo",
    "ethana",
    "baaki",
    "roobai",
    "rubai",
    "samaan",
}

INVOICE_KEYWORDS = [
    "invoice",
    "make bill",
    "create bill",
    "generate bill",
    "bill for",
    "bill",
    "receipt",
    "பில் போடு",
    "பில்",
    "ரசீது",
    "விலைப்பட்டியல்",
]

REPAYMENT_KEYWORDS = [
    "paid back",
    "gave back",
    "pay back",
    "repaid",
    "repayment",
    "returned",
    "return pannar",
    "settled",
    "cleared balance",
    "received from",
    "thiruppi kuduthar",
    "thiruppi",
    "vasool",
    "திருப்பி கொடுத்தார்",
    "திருப்பிக் கொடுத்தார்",
    "திருப்பி தந்தார்",
    "திருப்பி கொடுத்தான்",
    "திரும்ப கொடுத்தார்",
    "திரும்பத் தந்தார்",
    "கடன் அடைத்தார்",
    "கடன் திருப்பி",
    "வசூல்",
]

CREDIT_KEYWORDS = [
    "credit given",
    "on credit",
    "gave credit",
    "took credit",
    "credit",
    "udhaar",
    "udhar",
    "borrowed",
    "lent",
    "owes",
    "kadan",
    "vaanginar",
    "vanginar",
    "kuduthen",
    "கடன் வாங்கினார்",
    "கடன் வாங்கி",
    "கடன் வாங்கிய",
    "கடன் கொடுத்தேன்",
    "கடனுக்கு",
    "கடன்",
    "உதார்",
    "பற்று",
]

EXPENSE_KEYWORDS = [
    "expense",
    "expenses",
    "spent",
    "spend",
    "paid for",
    "petrol",
    "diesel",
    "fuel",
    "electricity",
    "eb bill",
    "water bill",
    "rent",
    "tea",
    "coffee",
    "snacks",
    "transport",
    "auto",
    "delivery",
    "salary",
    "wages",
    "repair",
    "maintenance",
    "selavu",
    "kharch",
    "செலவு",
    "பெட்ரோல்",
    "டீசல்",
    "வாடகை",
    "மின்சாரம்",
    "கட்டணம்",
    "சம்பளம்",
    "வாங்கினேன்",
]

SALE_KEYWORDS = [
    "sales",
    "sale",
    "sold",
    "bought",
    "purchased",
    "income",
    "earning",
    "earned",
    "revenue",
    "cash sale",
    "counter sale",
    "billing",
    "business",
    "paid cash",
    "gave cash",
    "cash paid",
    "virpanai",
    "viyabaram",
    "varavu",
    "விற்பனை",
    "வியாபாரம்",
    "வருமானம்",
    "விற்றேன்",
    "வரவு",
    "ரொக்க விற்பனை",
    "சாமான் வாங்கினார்",
    "வாங்கிட்டு",
    "கையில் கொடுத்தார்",
    "கையில் தந்தார்",
    "காசு கொடுத்தார்",
    "காசு தந்தார்",
    "பணம் கொடுத்தார்",
    "ரொக்கமாக கொடுத்தார்",
]

QUERY_TRIGGERS = [
    "how much",
    "what is",
    "what's",
    "how many",
    "tell me",
    "show me",
    "check",
    "total",
    "summary",
    "balance",
    "evvalavu",
    "evlo",
    "ethana",
    "enna",
    "baaki",
    "எவ்வளவு",
    "எத்தனை",
    "மொத்தம்",
    "பாக்கி",
    "என்ன",
    "சொல்லுங்க",
    "விவரம்",
    "கணக்கு",
]

NON_NAME_WORDS = {
    "today",
    "yesterday",
    "tomorrow",
    "innaiku",
    "iniku",
    "nethu",
    "sales",
    "sale",
    "sold",
    "bought",
    "expense",
    "expenses",
    "petrol",
    "diesel",
    "rent",
    "electricity",
    "credit",
    "repayment",
    "paid",
    "received",
    "balance",
    "back",
    "rupees",
    "rs",
    "inr",
    "cash",
    "total",
    "how",
    "much",
    "what",
    "did",
    "i",
    "earn",
    "earned",
    "today's",
    "my",
    "shop",
    "store",
    "customer",
    "invoice",
    "bill",
    "make",
    "create",
    "generate",
    "receipt",
    "for",
    "kg",
    "rice",
    "sugar",
    "milk",
    "oil",
    "tomatoes",
    "tomato",
    "lakh",
    "lakhs",
    "thousand",
    "hundred",
    "இன்று",
    "இன்னைக்கு",
    "நேற்று",
    "விற்பனை",
    "செலவு",
    "கடன்",
    "ரூபாய்",
    "ரூபா",
    "ருபா",
    "ரூபீஸ்",
    "ருபீஸ்",
    "மொத்தம்",
    "எவ்வளவு",
    "பில்",
    "ரசீது",
    "ஒரு",
    "ஒன்று",
    "இரண்டு",
    "ரெண்டு",
    "மூன்று",
    "மூணு",
    "நான்கு",
    "ஐந்து",
    "கிலோ",
    "கிராம்",
    "லிட்டர்",
    "தக்காளி",
    "அரிசி",
    "பால்",
    "சர்க்கரை",
    "வாங்கிட்டு",
    "வாங்கினார்",
    "கையில்",
    "காசு",
    "கொடுத்தார்",
    "தந்தார்",
    "பெட்ரோல்",
    "டீசல்",
}

TAMIL_PRODUCT_GLOSSARY = {
    "இரண்டு": "2",
    "ரெண்டு": "2",
    "ஒரு": "1",
    "ஒன்று": "1",
    "மூன்று": "3",
    "மூணு": "3",
    "நான்கு": "4",
    "நாலு": "4",
    "ஐந்து": "5",
    "அஞ்சு": "5",
    "ஆறு": "6",
    "ஏழு": "7",
    "எட்டு": "8",
    "ஒன்பது": "9",
    "பத்து": "10",
    "அரை": "0.5",
    "கிலோ": "kg",
    "கிராம்": "g",
    "லிட்டர்": "litres",
    "பாக்கெட்": "packets",
    "பீஸ்": "pieces",
    "தக்காளி": "tomatoes",
    "வெங்காயம்": "onions",
    "உருளைக்கிழங்கு": "potatoes",
    "அரிசி": "rice",
    "சர்க்கரை": "sugar",
    "பால்": "milk",
    "எண்ணெய்": "oil",
    "பருப்பு": "dal",
    "மளிகை": "groceries",
    "சாமான்": "goods",
}


def normalize_name(name: str) -> str:
    """Normalize customer names for case-insensitive and whitespace-safe matching."""
    return re.sub(r"\s+", " ", name.strip()).lower()


def detect_language(text: str) -> str:
    """Classify transcript language as 'ta', 'en', or 'mixed'."""
    has_tamil = bool(TAMIL_CHAR_RE.search(text))
    has_latin = bool(LATIN_CHAR_RE.search(text))
    lower_tokens = set(re.findall(r"[a-zA-Z]+", text.lower()))
    has_tanglish = bool(lower_tokens & TANGLISH_MARKERS)

    if has_tamil and has_latin:
        return "mixed"
    if has_tamil:
        return "ta"
    if has_tanglish:
        return "mixed"
    return "en"


def extract_date(text: str, reference_date: Optional[date] = None) -> tuple[date, list[str]]:
    """Extract transaction date and matched clues."""
    ref = reference_date or date.today()
    lower = text.lower()
    clues: list[str] = []

    if any(tok in lower for tok in ("yesterday", "nethu", "நேற்று")):
        clues.append("date:yesterday")
        return ref - timedelta(days=1), clues
    if any(tok in lower for tok in ("today", "innaiku", "iniku", "இன்று", "இன்னைக்கு")):
        clues.append("date:today")
        return ref, clues

    iso_match = ISO_DATE_RE.search(text)
    if iso_match:
        try:
            parsed = date(int(iso_match.group(1)), int(iso_match.group(2)), int(iso_match.group(3)))
            clues.append(f"date:{iso_match.group(0)}")
            return parsed, clues
        except ValueError:
            pass

    dmy_match = DMY_DATE_RE.search(text)
    if dmy_match:
        try:
            parsed = date(int(dmy_match.group(3)), int(dmy_match.group(2)), int(dmy_match.group(1)))
            clues.append(f"date:{dmy_match.group(0)}")
            return parsed, clues
        except ValueError:
            pass

    return ref, clues


def _parse_english_number_words(text: str) -> list[tuple[int, float, str]]:
    """Parse spoken English number sequences like 'two thousand five hundred' or '2.5 lakh'."""
    results: list[tuple[int, float, str]] = []
    for m in re.finditer(
        r"\b([0-9]+(?:\.[0-9]+)?)\s*(lakhs?|lacs?|thousands?|k)\b",
        text,
        flags=re.IGNORECASE,
    ):
        base = float(m.group(1))
        unit = m.group(2).lower()
        mult = 100000 if unit.startswith("l") else 1000
        results.append((m.start(), round(base * mult, 2), m.group(0)))

    tokens = list(re.finditer(r"[a-zA-Z]+", text.lower()))
    idx = 0
    while idx < len(tokens):
        tok = tokens[idx].group(0)
        if tok in ENGLISH_UNITS or tok in ENGLISH_SCALES:
            start_pos = tokens[idx].start()
            total = 0
            current = 0
            end_idx = idx
            used = False
            while end_idx < len(tokens):
                w = tokens[end_idx].group(0)
                if w in ENGLISH_UNITS:
                    current += ENGLISH_UNITS[w]
                    used = True
                elif w == "hundred":
                    current = (current or 1) * 100
                    used = True
                elif w in ("thousand", "lakh", "lakhs", "lac", "lacs"):
                    scale = 100000 if w.startswith("l") else 1000
                    total += (current or 1) * scale
                    current = 0
                    used = True
                elif w == "and" and used:
                    pass
                else:
                    break
                end_idx += 1
            val = float(total + current)
            if used and val > 0:
                end_pos = tokens[end_idx - 1].end()
                results.append((start_pos, val, text[start_pos:end_pos]))
                idx = end_idx
                continue
        idx += 1

    return results


def _parse_tamil_number_words(text: str) -> list[tuple[int, float, str]]:
    """Parse spoken Tamil numbers including compound 'இரண்டாயிரத்து ஐநூறு' or '2 லட்சம்'."""
    results: list[tuple[int, float, str]] = []

    for m in re.finditer(r"([0-9]+(?:\.[0-9]+)?)\s*(லட்சம்|இலட்சம்|ஆயிரம்)", text):
        base = float(m.group(1))
        mult = 100000 if "லட்சம்" in m.group(2) else 1000
        results.append((m.start(), round(base * mult, 2), m.group(0)))

    tamil_tokens = list(re.finditer(r"[\u0B80-\u0BFF]+", text))
    idx = 0
    while idx < len(tamil_tokens):
        w = tamil_tokens[idx].group(0)
        if w in TAMIL_COMPOUND_NUMBERS or w in TAMIL_SMALL_UNITS:
            start_pos = tamil_tokens[idx].start()
            total = 0
            current = 0
            end_idx = idx
            matched = False
            while end_idx < len(tamil_tokens):
                tok = tamil_tokens[end_idx].group(0)
                if tok in TAMIL_COMPOUND_NUMBERS:
                    val = TAMIL_COMPOUND_NUMBERS[tok]
                    if val >= 100000:
                        total += (current or 1) * val
                        current = 0
                    elif val >= 1000:
                        total += val if current == 0 else current * 1000
                        current = 0
                    else:
                        current += val
                    matched = True
                elif tok in TAMIL_SMALL_UNITS:
                    current += TAMIL_SMALL_UNITS[tok]
                    matched = True
                else:
                    break
                end_idx += 1
            final_val = float(total + current)
            if matched and final_val > 0:
                end_pos = tamil_tokens[end_idx - 1].end()
                results.append((start_pos, final_val, text[start_pos:end_pos]))
                idx = end_idx
                continue
        idx += 1

    return results


def extract_all_amounts(text: str) -> list[tuple[int, float, str, bool]]:
    """Return ordered list of (char_pos, amount, raw_match, is_currency_explicit).

    Explicitly masks dates AND numeric/spoken quantity-unit expressions
    (e.g. '2 kg', 'இரண்டு கிலோ') so currency amounts like '100 ரூபீஸ்' or '120 rupees'
    always win over item quantities.
    """
    cleaned = ISO_DATE_RE.sub(lambda m: " " * len(m.group(0)), text)
    cleaned = DMY_DATE_RE.sub(lambda m: " " * len(m.group(0)), cleaned)
    cleaned = QUANTITY_UNIT_RE.sub(lambda m: " " * len(m.group(0)), cleaned)

    currency_found: list[tuple[int, float, str, bool]] = []
    generic_found: list[tuple[int, float, str, bool]] = []
    occupied_spans: list[tuple[int, int]] = []

    def overlaps(s: int, e: int) -> bool:
        return any(not (e <= os or s >= oe) for os, oe in occupied_spans)

    # 1. Numeric amounts with explicit currency markers (highest priority!)
    currency_patterns = [
        r"(?:₹|rs\.?|inr|ரூ\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)",
        rf"([0-9][0-9,]*(?:\.[0-9]{{1,2}})?)\s*{CURRENCY_SUFFIX_PATTERN}",
    ]
    for pat in currency_patterns:
        for m in re.finditer(pat, cleaned, flags=re.IGNORECASE):
            if overlaps(m.start(), m.end()):
                continue
            try:
                val = float(m.group(1).replace(",", ""))
                if val > 0:
                    currency_found.append((m.start(), round(val, 2), m.group(0).strip(), True))
                    occupied_spans.append((m.start(), m.end()))
            except ValueError:
                continue

    # 2. Spoken unit multipliers / Indian number words (quantities already masked above!)
    for pos, val, raw in _parse_english_number_words(cleaned) + _parse_tamil_number_words(cleaned):
        end = pos + len(raw)
        if not overlaps(pos, end):
            currency_found.append((pos, val, raw, True))
            occupied_spans.append((pos, end))

    # 3. Standalone positive numbers (fallback only when no currency-explicit match exists, or for 2nd payment cue)
    for m in re.finditer(
        r"(?<![A-Za-z0-9])([0-9][0-9,]*(?:\.[0-9]{1,2})?)(?![A-Za-z0-9])", cleaned
    ):
        if overlaps(m.start(), m.end()):
            continue
        try:
            val = float(m.group(1).replace(",", ""))
            if val > 0:
                generic_found.append((m.start(), round(val, 2), m.group(1), False))
                occupied_spans.append((m.start(), m.end()))
        except ValueError:
            continue

    currency_found.sort(key=lambda item: item[0])
    generic_found.sort(key=lambda item: item[0])

    if currency_found:
        extra_payment = [
            g
            for g in generic_found
            if any(
                k in text[max(0, g[0] - 25) : min(len(text), g[0] + len(g[2]) + 20)].lower()
                for k in ("paid", "received", "cash", "balance", "due", "கொடுத்த", "பாக்கி")
            )
        ]
        combined = currency_found + extra_payment
        combined.sort(key=lambda item: item[0])
        return combined

    return generic_found


def extract_amount(text: str) -> tuple[Optional[float], list[str]]:
    """Extract primary monetary amount in INR without mistaking dates or quantities for amounts."""
    all_amounts = extract_all_amounts(text)
    if not all_amounts:
        return None, []
    return all_amounts[0][1], [f"amount:{all_amounts[0][2]}"]


def _match_keywords(text: str, keywords: list[str]) -> list[str]:
    lower = text.lower()
    hits: list[str] = []
    for kw in keywords:
        if TAMIL_CHAR_RE.search(kw):
            if kw in text:
                hits.append(kw)
        else:
            if re.search(rf"(?<![a-z]){re.escape(kw)}(?![a-z])", lower):
                hits.append(kw)
    return hits


def _strip_tamil_dative(token: str) -> str:
    for suffix in ("க்கு", "கிட்ட", "விடம்", "டம்"):
        if token.endswith(suffix) and len(token) > len(suffix) + 1:
            return token[: -len(suffix)]
    return token


def find_customer_matches(
    text: str,
    existing_customers: Iterable[tuple[int, str, Optional[str]]],
    confirmed_aliases: Iterable[tuple[str, int, str, Optional[str]]] = (),
    alternatives: Iterable[str] = (),
) -> tuple[
    Optional[int],
    Optional[str],
    Optional[str],
    Optional[str],
    list[CustomerSuggestion],
    list[CorrectionSuggestion],
]:
    """Match exact customers, confirmed aliases, and phonetic/cross-script/ASR-alternative suggestions."""
    lower = text.lower()
    cust_list = list(existing_customers)
    sorted_customers = sorted(cust_list, key=lambda item: -len(item[1]))

    for cid, cname, cphone in sorted_customers:
        c_lower = cname.lower().strip()
        if not c_lower:
            continue
        if TAMIL_CHAR_RE.search(cname):
            if cname in text:
                return cid, cname, cphone, None, [], []
        else:
            if re.search(rf"(?<![a-z]){re.escape(c_lower)}(?![a-z])", lower):
                return cid, cname, cphone, None, [], []

    sorted_aliases = sorted(confirmed_aliases, key=lambda item: -len(item[0]))
    for alias, cid, cname, cphone in sorted_aliases:
        a_lower = alias.lower().strip()
        if not a_lower:
            continue
        hit = (alias in text) if TAMIL_CHAR_RE.search(alias) else bool(
            re.search(rf"(?<![a-z]){re.escape(a_lower)}(?![a-z])", lower)
        )
        if hit:
            corr = CorrectionSuggestion(
                original_text=alias,
                suggested_text=cname,
                category="customer",
                reason=f"Matched saved alias '{alias}' for customer {cname}",
                customer_id=cid,
                customer_phone=cphone,
            )
            return cid, cname, cphone, alias, [], [corr]

    tokens = re.findall(r"[\u0B80-\u0BFF]+|[A-Za-z][A-Za-z.'-]{1,30}", text)
    suggestions: list[CustomerSuggestion] = []
    corrections: list[CorrectionSuggestion] = []
    seen_ids: set[int] = set()

    alt_list = [a.strip() for a in alternatives if a and a.strip()]
    for alt_text in alt_list:
        alt_lower = alt_text.lower()
        for cid, cname, cphone in sorted_customers:
            if cid in seen_ids:
                continue
            c_lower = cname.lower().strip()
            matched_alt = (cname in alt_text) if TAMIL_CHAR_RE.search(cname) else bool(
                re.search(rf"(?<![a-z]){re.escape(c_lower)}(?![a-z])", alt_lower)
            )
            if matched_alt:
                suggestions.append(
                    CustomerSuggestion(
                        id=cid,
                        name=cname,
                        phone=cphone,
                        similarity=0.92,
                        match_reason="speech_alternative",
                    )
                )
                seen_ids.add(cid)

    for tok in tokens:
        cleaned_tok = _strip_tamil_dative(tok) if TAMIL_CHAR_RE.search(tok) else tok
        tok_norm = normalize_name(cleaned_tok)
        if tok_norm in NON_NAME_WORDS or len(tok_norm) < 3:
            continue
        for cid, cname, cphone in cust_list:
            score = phonetic_similarity(cleaned_tok, cname)
            if score >= 0.68:
                reason = (
                    "tamil_transliteration"
                    if (TAMIL_CHAR_RE.search(cleaned_tok) != bool(TAMIL_CHAR_RE.search(cname)))
                    else "phonetic"
                )
                if cid not in seen_ids:
                    suggestions.append(
                        CustomerSuggestion(
                            id=cid,
                            name=cname,
                            phone=cphone,
                            similarity=score,
                            match_reason=reason,
                        )
                    )
                    seen_ids.add(cid)
                corrections.append(
                    CorrectionSuggestion(
                        original_text=cleaned_tok,
                        suggested_text=cname,
                        category="customer",
                        reason=f"Possible {reason.replace('_', ' ')} match ({int(score * 100)}%)",
                        customer_id=cid,
                        customer_phone=cphone,
                    )
                )

    suggestions.sort(key=lambda s: -s.similarity)
    dedup_corr: list[CorrectionSuggestion] = []
    seen_corr: set[tuple[str, str]] = set()
    for c in corrections:
        key = (c.original_text.lower(), c.suggested_text.lower())
        if key not in seen_corr:
            seen_corr.add(key)
            dedup_corr.append(c)

    return None, None, None, None, suggestions[:4], dedup_corr[:4]


def extract_customer_name(
    text: str,
    existing_customers: Iterable[tuple[int, str, Optional[str]]],
    tx_type: Optional[str],
    is_query: bool = False,
    confirmed_aliases: Iterable[tuple[str, int, str, Optional[str]]] = (),
    alternatives: Iterable[str] = (),
) -> tuple[
    Optional[int],
    Optional[str],
    Optional[str],
    Optional[str],
    list[CustomerSuggestion],
    list[CorrectionSuggestion],
    list[str],
]:
    """Extract customer name and non-destructive match suggestions."""
    matched_id, matched_name, matched_phone, matched_alias, suggestions, corrections = find_customer_matches(
        text, existing_customers, confirmed_aliases=confirmed_aliases, alternatives=alternatives
    )
    if matched_name:
        return (
            matched_id,
            matched_name,
            matched_phone,
            matched_alias,
            suggestions,
            corrections,
            [f"known_customer:{matched_name}"],
        )

    candidates: list[str] = []
    if is_query:
        query_patterns = [
            r"^([\u0B80-\u0BFF]+(?:\s+[\u0B80-\u0BFF]+)?)\s+(?:எவ்வளவு|எத்தனை|கடன்|பாக்கி)",
            r"^([A-Za-z][A-Za-z.'-]{1,30}(?:\s+[A-Za-z][A-Za-z.'-]{1,20})?)\s+(?:owes|owe|balance|kadan|credit|evvalavu|evlo|baaki)",
            r"(?:balance|credit|kadan|owes)\s+(?:of|for|from|to)\s+([A-Za-z\u0B80-\u0BFF][A-Za-z\u0B80-\u0BFF .'-]{1,35})",
        ]
        for pat in query_patterns:
            m = re.search(pat, text.strip(), flags=re.IGNORECASE)
            if m:
                candidates.append(m.group(1).strip())
    else:
        tx_patterns = [
            # Tamil: "சக்தி இரண்டு கிலோ..." / "ரவி 500 ரூபாய் கடன் வாங்கினார்."
            r"^([\u0B80-\u0BFF]+)\s+(?:ஒரு|ஒன்று|இரண்டு|ரெண்டு|மூன்று|மூணு|நான்கு|நாலு|ஐந்து|அஞ்சு|ஆறு|ஏழு|எட்டு|ஒன்பது|பத்து|₹|rs\.?|\d|கடன்|திருப்பி|திரும்ப|பில்|சாமான்|வாங்கினார்|வாங்கிட்டு)",
            # Tamil general leading subject when transaction involves customer sale/credit/repayment
            r"^([\u0B80-\u0BFF]+)\s+.+?(?:வாங்கிட்டு|வாங்கினார்|கடன்|திருப்பி|கொடுத்தார்|தந்தார்)",
            # English/Tanglish leading subject
            r"^([A-Za-z][A-Za-z.'-]{1,30}(?:\s+[A-Za-z][A-Za-z.'-]{1,20})?)\s+(?:paid back|gave back|repaid|returned|settled|took|bought|purchased|borrowed|owes|credit|kadan|₹|rs\.?|\d)",
            r"(?:credit to|invoice for|bill for|sold to|from|to)\s+([A-Za-z\u0B80-\u0BFF][A-Za-z\u0B80-\u0BFF.'-]{1,30})(?:\s|$|\.|,|\d)",
        ]
        for pat in tx_patterns:
            m = re.search(pat, text.strip(), flags=re.IGNORECASE)
            if m:
                candidates.append(m.group(1).strip())

    for cand in candidates:
        cleaned = re.sub(r"[.,?!:;]+$", "", cand).strip()
        cleaned = re.sub(
            r"\s+(?:bought|purchased|took|paid|gave|borrowed|settled|returned|repaid)$",
            "",
            cleaned,
            flags=re.IGNORECASE,
        ).strip()
        if TAMIL_CHAR_RE.search(cleaned):
            cleaned = _strip_tamil_dative(cleaned)
        tokens = [t.lower() for t in re.split(r"\s+", cleaned) if t]
        if not tokens or all(tok in NON_NAME_WORDS for tok in tokens):
            continue
        if len(tokens) == 1 and tokens[0] in NON_NAME_WORDS:
            continue
        if is_query or tx_type in ("credit_given", "repayment", "partial_sale", "sale", None):
            formatted = cleaned if TAMIL_CHAR_RE.search(cleaned) else cleaned.title()
            return (
                None,
                formatted,
                None,
                None,
                suggestions,
                corrections,
                [f"extracted_customer:{formatted}"],
            )

    return None, None, None, None, suggestions, corrections, []


def _extract_partial_payment_amounts(
    text: str, amounts: list[tuple[int, float, str, bool]]
) -> Optional[tuple[float, float, float]]:
    """Detect partial-payment sale amounts (total, received, balance) when >= 2 amounts appear."""
    if len(amounts) < 2:
        return None

    lower = text.lower()
    has_paid_cue = any(
        cue in lower or cue in text
        for cue in (
            "paid",
            "received",
            "advance",
            "cash",
            "gave",
            "கொடுத்தார்",
            "கொடுத்தான்",
            "தந்தார்",
            "செலுத்தினார்",
            "கட்டினார்",
        )
    )
    has_balance_cue = any(
        cue in lower or cue in text
        for cue in ("balance", "remaining", "credit", "due", "baaki", "kadan", "பாக்கி", "கடன்")
    )
    if not (has_paid_cue or has_balance_cue):
        return None

    total_val: Optional[float] = None
    paid_val: Optional[float] = None
    balance_val: Optional[float] = None

    for pos, val, raw, _ in amounts:
        before = text[max(0, pos - 32) : pos].lower()
        after = text[pos + len(raw) : min(len(text), pos + len(raw) + 20)].lower()
        window_before_ta = text[max(0, pos - 24) : pos]
        window_after_ta = text[pos + len(raw) : min(len(text), pos + len(raw) + 20)]

        if (
            any(k in before for k in ("paid", "received", "advance", "gave"))
            or any(k in after for k in ("cash", "paid", "கொடுத்தார்", "தந்தார்"))
            or any(k in window_before_ta for k in ("கொடுத்த", "பெற்ற"))
            or any(k in window_after_ta for k in ("கொடுத்தார்", "தந்தார்"))
        ):
            paid_val = val
        elif any(k in before for k in ("balance", "remaining", "due", "baaki", "credit")) or any(
            k in after for k in ("balance", "due", "credit", "kadan", "பாக்கி", "கடன்")
        ):
            balance_val = val
        elif total_val is None:
            total_val = val

    if total_val is None and paid_val is not None and balance_val is not None:
        total_val = round(paid_val + balance_val, 2)
    elif total_val is not None and paid_val is None and balance_val is not None:
        paid_val = round(max(0.0, total_val - balance_val), 2)
    elif total_val is None and len(amounts) >= 2 and has_paid_cue:
        total_val = amounts[0][1]
        paid_val = amounts[1][1]

    if total_val is not None and paid_val is not None and 0 < paid_val < total_val:
        balance = round(total_val - paid_val, 2)
        return round(total_val, 2), round(paid_val, 2), balance

    return None


def is_query_transcript(text: str) -> tuple[bool, list[str]]:
    """Determine if transcript is a business question rather than a new transaction."""
    stripped = text.strip()
    clues: list[str] = []
    if stripped.endswith("?"):
        clues.append("question_mark")

    hits = _match_keywords(stripped, QUERY_TRIGGERS)
    clues.extend(f"query:{h}" for h in hits)

    amount, _ = extract_amount(stripped)
    if "?" in stripped or hits:
        if amount is None or "?" in stripped or any(
            q in stripped.lower()
            for q in (
                "how much",
                "what is",
                "what's",
                "tell me",
                "show me",
                "எவ்வளவு",
                "எத்தனை",
                "evvalavu",
                "evlo",
            )
        ):
            return True, clues

    return False, []


def classify_query(
    text: str, existing_customers: Iterable[tuple[int, str, Optional[str]]]
) -> tuple[str, str, Optional[int], Optional[str]]:
    """Classify business query type, date scope, and optional customer."""
    lower = text.lower()

    date_scope = "today"
    if any(w in lower for w in ("yesterday", "nethu", "நேற்று")):
        date_scope = "yesterday"
    elif any(w in lower for w in ("all time", "overall", "so far", "total", "இதுவரை", "மொத்த")):
        if not any(w in lower for w in ("today", "innaiku", "இன்று", "இன்னைக்கு")):
            date_scope = "all"

    cid, cname, _, _, _, _, _ = extract_customer_name(
        text, existing_customers, tx_type=None, is_query=True
    )

    has_credit_word = bool(
        _match_keywords(text, CREDIT_KEYWORDS + ["balance", "owes", "owe", "pending", "baaki", "பாக்கி"])
    )
    has_repay_word = bool(_match_keywords(text, REPAYMENT_KEYWORDS))
    has_expense_word = bool(_match_keywords(text, EXPENSE_KEYWORDS))
    has_sale_word = bool(_match_keywords(text, SALE_KEYWORDS))

    if cname and (has_credit_word or has_repay_word or "எவ்வளவு" in text or "balance" in lower or "owe" in lower):
        return "customer_balance", "all", cid, cname
    if has_credit_word:
        return "outstanding_total", "all", None, None
    if has_expense_word and not has_sale_word:
        return "daily_expenses", date_scope, None, None
    if has_sale_word and not has_expense_word:
        return "daily_sales", date_scope, None, None
    if "net cash" in lower or "cash movement" in lower or "சுருக்கம்" in text or "summary" in lower:
        return "business_summary", date_scope, None, None
    return "business_summary", date_scope, cid, cname


def _collect_vocabulary_suggestions(
    text: str,
    learned_vocab: Iterable[tuple[str, str, str]] = (),
) -> tuple[str, list[CorrectionSuggestion]]:
    """Apply remembered vocabulary corrections cleanly and surface built-in ASR hints."""
    corrected = text
    suggestions: list[CorrectionSuggestion] = []
    lower = text.lower()

    for spoken, replacement, category in learned_vocab:
        if re.search(rf"(?<![A-Za-z]){re.escape(spoken)}(?![A-Za-z])", lower, flags=re.IGNORECASE):
            corrected = re.sub(
                rf"(?<![A-Za-z]){re.escape(spoken)}(?![A-Za-z])",
                replacement,
                corrected,
                flags=re.IGNORECASE,
            )
            suggestions.append(
                CorrectionSuggestion(
                    original_text=spoken,
                    suggested_text=replacement,
                    category=category if category in ("customer", "product", "business_term") else "business_term",  # type: ignore[arg-type]
                    reason="Applied remembered correction",
                )
            )

    for bad, (good, cat) in BUILTIN_VOCABULARY_CORRECTIONS.items():
        if re.search(rf"\b{re.escape(bad)}\b", lower):
            suggestions.append(
                CorrectionSuggestion(
                    original_text=bad,
                    suggested_text=good,
                    category=cat,  # type: ignore[arg-type]
                    reason="Common voice recognition correction",
                )
            )

    return corrected, suggestions


def build_clean_description(
    text: str, tx_type: Optional[str], customer_name: Optional[str]
) -> str:
    """Create a tidy default description from the dictated transcript."""
    cleaned = text.strip().rstrip(".!?")

    if tx_type == "credit_given" and customer_name:
        return f"Credit given to {customer_name}" if not TAMIL_CHAR_RE.search(text) else f"{customer_name} - கடன்"
    if tx_type == "repayment" and customer_name:
        return f"Repayment from {customer_name}" if not TAMIL_CHAR_RE.search(text) else f"{customer_name} - கடன் திருப்பி"
    if tx_type == "partial_sale" and customer_name:
        return f"Partial-payment sale to {customer_name}" if not TAMIL_CHAR_RE.search(text) else f"{customer_name} - பகுதி கட்டண விற்பனை"

    simplified = re.sub(
        rf"(?:₹|rs\.?|inr|ரூ\.?)\s*[0-9,]+(?:\.[0-9]{{1,2}})?|[0-9,]+(?:\.[0-9]{{1,2}})?\s*{CURRENCY_SUFFIX_PATTERN}",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    simplified = re.sub(
        r"^(?:today|yesterday|innaiku|iniku|nethu|இன்று|இன்னைக்கு|நேற்று)\b[\s,:-]*",
        "",
        simplified.strip(),
        flags=re.IGNORECASE,
    )

    if tx_type == "sale" and customer_name:
        # Remove leading customer name and colloquial sale/cash verbs to isolate item description (e.g., '2 kg tomatoes')
        if simplified.lower().startswith(customer_name.lower()):
            simplified = simplified[len(customer_name) :].strip()
        simplified = re.sub(
            r"^(?:bought|purchased|took|sold|for)\b\s*",
            "",
            simplified,
            flags=re.IGNORECASE,
        )
        simplified = re.sub(
            r"\b(?:and\s+paid|paid\s+cash|gave\s+cash|in\s+cash|for)\s*$",
            "",
            simplified,
            flags=re.IGNORECASE,
        )
        for ta_verb in (
            "வாங்கிட்டு",
            "வாங்கினார்",
            "கையில் கொடுத்தார்",
            "கையில் தந்தார்",
            "காசு கொடுத்தார்",
            "காசு தந்தார்",
            "பணம் கொடுத்தார்",
            "ரொக்கமாக கொடுத்தார்",
            "கொடுத்தார்",
            "தந்தார்",
            "கையில்",
            "காசு",
        ):
            simplified = simplified.replace(ta_verb, " ")

        # Normalize common Tamil product & quantity words cleanly (e.g., "இரண்டு கிலோ தக்காளி" -> "2 kg tomatoes")
        tokens = [t for t in re.split(r"\s+", simplified.strip()) if t]
        mapped_tokens = [TAMIL_PRODUCT_GLOSSARY.get(tok, tok) for tok in tokens]
        simplified = " ".join(mapped_tokens)

    simplified = re.sub(r"\s+", " ", simplified).strip(" ,.-")

    if simplified and len(simplified) >= 3:
        if not TAMIL_CHAR_RE.search(simplified[0]):
            return simplified[0].upper() + simplified[1:]
        return simplified

    defaults = {
        "sale": "Daily sales",
        "expense": "Business expense",
        "credit_given": "Customer credit",
        "repayment": "Customer repayment",
        "partial_sale": "Partial-payment sale",
    }
    return defaults.get(tx_type or "", cleaned or "Recorded transaction")


def parse_transcript(
    transcript: str,
    existing_customers: Iterable[tuple[int, str, Optional[str]]] | Iterable[tuple[int, str]] = (),
    language_hint: str = "auto",
    input_source: str = "wispr_flow",
    reference_date: Optional[date] = None,
    confirmed_aliases: Iterable[tuple[str, int, str, Optional[str]]] = (),
    learned_vocab: Iterable[tuple[str, str, str]] = (),
    alternatives: Iterable[str] = (),
    recognition_confidence: Optional[float] = None,
) -> VoiceParseResponse:
    """Parse a dictated/entered transcript into a reviewable draft or query intent."""
    cust_tuples: list[tuple[int, str, Optional[str]]] = []
    for item in existing_customers:
        if len(item) == 2:
            cust_tuples.append((item[0], item[1], None))  # type: ignore[index]
        else:
            cust_tuples.append((item[0], item[1], item[2]))  # type: ignore[index]

    raw = transcript.strip()
    corrected_text, vocab_suggestions = _collect_vocabulary_suggestions(raw, learned_vocab=learned_vocab)
    detected_lang = detect_language(corrected_text)

    query_flag, _ = is_query_transcript(corrected_text)
    if query_flag:
        q_type, _, _, _ = classify_query(corrected_text, cust_tuples)
        return VoiceParseResponse(
            intent="query",
            transcript=raw,
            corrected_transcript=corrected_text,
            detected_language=detected_lang,  # type: ignore[arg-type]
            input_source=input_source,
            draft=None,
            answer=None,
            message=f"Interpreted as a business question ({q_type}).",
        )

    matched_clues: dict[str, list[str]] = {}
    tx_date, date_clues = extract_date(corrected_text, reference_date=reference_date)
    if date_clues:
        matched_clues["date"] = date_clues

    all_amounts = extract_all_amounts(corrected_text)
    partial_amounts = _extract_partial_payment_amounts(corrected_text, all_amounts)
    amount = all_amounts[0][1] if all_amounts else None
    if all_amounts:
        matched_clues["amount"] = [f"amount:{all_amounts[0][2]}"]

    invoice_hits = _match_keywords(corrected_text, INVOICE_KEYWORDS)
    suggest_invoice = bool(invoice_hits)
    if invoice_hits:
        matched_clues["invoice"] = invoice_hits

    repay_hits = _match_keywords(corrected_text, REPAYMENT_KEYWORDS)
    credit_hits = _match_keywords(corrected_text, CREDIT_KEYWORDS)
    expense_hits = _match_keywords(corrected_text, EXPENSE_KEYWORDS)
    sale_hits = _match_keywords(corrected_text, SALE_KEYWORDS)

    tx_type: Optional[str] = None
    total_amount: Optional[float] = None
    received_amount: Optional[float] = None
    balance_due: Optional[float] = None

    if partial_amounts is not None and not expense_hits:
        tx_type = "partial_sale"
        total_amount, received_amount, balance_due = partial_amounts
        amount = total_amount
        matched_clues["type"] = ["partial_payment"]
    elif repay_hits and not sale_hits and not partial_amounts:
        tx_type = "repayment"
        matched_clues["type"] = repay_hits
    elif credit_hits and not sale_hits:
        tx_type = "credit_given"
        matched_clues["type"] = credit_hits
    elif expense_hits and not sale_hits:
        tx_type = "expense"
        matched_clues["type"] = expense_hits
    elif sale_hits and not expense_hits:
        tx_type = "sale"
        matched_clues["type"] = sale_hits
    elif invoice_hits and not expense_hits:
        tx_type = "sale"
        matched_clues["type"] = invoice_hits
    elif expense_hits and sale_hits:
        tx_type = "expense" if len(expense_hits) >= len(sale_hits) else "sale"
        matched_clues["type"] = expense_hits + sale_hits

    (
        cid,
        cname,
        cphone,
        matched_alias,
        suggestions,
        customer_corrections,
        customer_clues,
    ) = extract_customer_name(
        corrected_text,
        cust_tuples,
        tx_type=tx_type,
        is_query=False,
        confirmed_aliases=confirmed_aliases,
        alternatives=alternatives,
    )
    if customer_clues:
        matched_clues["customer"] = customer_clues

    possible_corrections = customer_corrections + vocab_suggestions

    missing_fields: list[str] = []
    uncertain_fields: list[str] = []
    warnings: list[str] = []

    if recognition_confidence is not None and recognition_confidence < 0.72:
        warnings.append(
            f"Browser speech confidence was moderate ({int(recognition_confidence * 100)}%). Please check names and numbers carefully."
        )

    if tx_type is None:
        missing_fields.append("transaction_type")
        if cname and amount is not None:
            warnings.append(
                f"Clarification needed: Is ₹{amount:g} for {cname} a Cash Sale, Credit Given, or Repayment?"
            )
        else:
            warnings.append(
                "Could not clearly determine if this is a Sale, Partial Payment, Expense, Credit Given, or Repayment. Please select the type."
            )
    elif expense_hits and sale_hits:
        uncertain_fields.append("transaction_type")
        warnings.append("Both sales and expense words were detected. Please verify the transaction type.")

    if amount is None:
        missing_fields.append("amount")
        warnings.append("Amount could not be detected. Please enter the amount in rupees.")
    elif len(all_amounts) > 1 and partial_amounts is None:
        uncertain_fields.append("amount")
        warnings.append(
            f"Multiple numbers were detected ({', '.join(str(a[1]) for a in all_amounts[:3])}). Please verify the amount."
        )

    if tx_type in ("credit_given", "repayment", "partial_sale") and not cname:
        missing_fields.append("customer_name")
        warnings.append("Customer name is missing. Please select or type the customer name.")

    if not cid and suggestions:
        uncertain_fields.append("customer_name")
        names_str = ", ".join(s.name for s in suggestions)
        warnings.append(
            f"Possible matching customer(s) found: {names_str}. Tap a suggestion or confirm the spelling."
        )

    description = build_clean_description(corrected_text, tx_type, cname)

    if not missing_fields and not uncertain_fields:
        confidence = "high"
    elif tx_type is not None and (amount is not None or cname is not None):
        confidence = "medium"
    else:
        confidence = "low"

    draft = ParsedTransactionDraft(
        transaction_type=tx_type,  # type: ignore[arg-type]
        amount=amount,
        total_amount=total_amount,
        received_amount=received_amount,
        balance_due=balance_due,
        description=description,
        customer_name=cname,
        customer_phone=cphone,
        matched_customer_id=cid,
        matched_alias=matched_alias,
        suggested_customers=suggestions,
        possible_corrections=possible_corrections,
        suggest_invoice=suggest_invoice,
        transaction_date=tx_date,
        confidence=confidence,  # type: ignore[arg-type]
        missing_fields=missing_fields,
        uncertain_fields=uncertain_fields,
        warnings=warnings,
        matched_clues=matched_clues,
    )

    intent = "transaction" if (tx_type is not None and amount is not None) else "uncertain"
    msg = (
        "Transaction interpreted. Please review and confirm before saving."
        if not missing_fields and not uncertain_fields
        else "Some details need clarification. Please verify the highlighted fields before saving."
    )

    return VoiceParseResponse(
        intent=intent,  # type: ignore[arg-type]
        transcript=raw,
        corrected_transcript=corrected_text,
        detected_language=detected_lang,  # type: ignore[arg-type]
        input_source=input_source,
        draft=draft,
        answer=None,
        message=msg,
    )
