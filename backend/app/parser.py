"""Transparent, deterministic bilingual (English / Tamil / Tanglish) voice transcript parser.

No paid LLM or hidden external API is required. Every parsed draft includes
explicit confidence, missing/uncertain fields, and matched clues so the user
always reviews and confirms before saving.
"""

from __future__ import annotations

import re
from datetime import date, timedelta
from typing import Iterable, Optional

from app.schemas import ParsedTransactionDraft, VoiceParseResponse

TAMIL_CHAR_RE = re.compile(r"[\u0B80-\u0BFF]")
LATIN_CHAR_RE = re.compile(r"[A-Za-z]")
ISO_DATE_RE = re.compile(r"\b(\d{4})-(\d{2})-(\d{2})\b")
DMY_DATE_RE = re.compile(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b")

# Word numbers for common dictated amounts
ENGLISH_WORD_NUMBERS = {
    "hundred": 100,
    "one hundred": 100,
    "two hundred": 200,
    "three hundred": 300,
    "four hundred": 400,
    "five hundred": 500,
    "six hundred": 600,
    "seven hundred": 700,
    "eight hundred": 800,
    "nine hundred": 900,
    "thousand": 1000,
    "one thousand": 1000,
    "two thousand": 2000,
    "three thousand": 3000,
    "four thousand": 4000,
    "five thousand": 5000,
    "ten thousand": 10000,
}

TAMIL_WORD_NUMBERS = {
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
    "இரண்டாயிரம்": 2000,
    "மூவாயிரம்": 3000,
    "ஐயாயிரம்": 5000,
    "பத்தாயிரம்": 10000,
}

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
    "kuduthen",
    "kuduthar",
    "thiruppi",
    "evvalavu",
    "evlo",
    "ethana",
    "baaki",
    "roobai",
    "rubai",
}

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
    "purchase",
    "purchased",
    "bought",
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
    "income",
    "earning",
    "earned",
    "revenue",
    "cash sale",
    "counter sale",
    "billing",
    "business",
    "virpanai",
    "viyabaram",
    "varavu",
    "விற்பனை",
    "வியாபாரம்",
    "வருமானம்",
    "விற்றேன்",
    "வரவு",
    "ரொக்க விற்பனை",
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
    "expense",
    "expenses",
    "petrol",
    "diesel",
    "rent",
    "electricity",
    "credit",
    "repayment",
    "paid",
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
    "இன்று",
    "இன்னைக்கு",
    "நேற்று",
    "விற்பனை",
    "செலவு",
    "கடன்",
    "ரூபாய்",
    "மொத்தம்",
    "எவ்வளவு",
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


def extract_amount(text: str) -> tuple[Optional[float], list[str]]:
    """Extract monetary amount in INR without mistaking date strings for amounts."""
    clues: list[str] = []
    # Mask explicit date patterns first so YYYY-MM-DD or DD/MM/YYYY digits aren't read as amounts
    cleaned = ISO_DATE_RE.sub(" ", text)
    cleaned = DMY_DATE_RE.sub(" ", cleaned)

    # Prefer numbers explicitly adjacent to currency markers
    currency_patterns = [
        r"(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)",
        r"([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s*(?:/-|rupees?|rs\.?|inr|ரூபாய்|ரூ|roobai|rubai)",
    ]
    for pat in currency_patterns:
        match = re.search(pat, cleaned, flags=re.IGNORECASE)
        if match:
            raw_num = match.group(1).replace(",", "")
            try:
                val = float(raw_num)
                if val > 0:
                    clues.append(f"amount:{match.group(0).strip()}")
                    return round(val, 2), clues
            except ValueError:
                continue

    # Fallback: any positive standalone number
    generic_matches = re.findall(r"(?<![A-Za-z0-9])([0-9][0-9,]*(?:\.[0-9]{1,2})?)(?![A-Za-z0-9])", cleaned)
    for raw in generic_matches:
        try:
            val = float(raw.replace(",", ""))
            if val > 0:
                clues.append(f"amount:{raw}")
                return round(val, 2), clues
        except ValueError:
            continue

    # Word number fallback (English & Tamil)
    lower = cleaned.lower()
    for phrase, val in sorted(ENGLISH_WORD_NUMBERS.items(), key=lambda item: -len(item[0])):
        if re.search(rf"\b{re.escape(phrase)}\b", lower):
            clues.append(f"amount_word:{phrase}")
            return float(val), clues

    for phrase, val in sorted(TAMIL_WORD_NUMBERS.items(), key=lambda item: -len(item[0])):
        if phrase in cleaned:
            clues.append(f"amount_word:{phrase}")
            return float(val), clues

    return None, clues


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


def match_existing_customer(
    text: str, existing_customers: Iterable[tuple[int, str]]
) -> tuple[Optional[int], Optional[str]]:
    """Find an existing customer mentioned in the transcript."""
    lower = text.lower()
    # Check longest names first to avoid partial match shadowing
    sorted_customers = sorted(existing_customers, key=lambda item: -len(item[1]))
    for cid, cname in sorted_customers:
        c_lower = cname.lower().strip()
        if not c_lower:
            continue
        if TAMIL_CHAR_RE.search(cname):
            if cname in text:
                return cid, cname
        else:
            if re.search(rf"(?<![a-z]){re.escape(c_lower)}(?![a-z])", lower):
                return cid, cname
    return None, None


def extract_customer_name(
    text: str,
    existing_customers: Iterable[tuple[int, str]],
    tx_type: Optional[str],
    is_query: bool = False,
) -> tuple[Optional[int], Optional[str], list[str]]:
    """Extract customer name either from known DB customers or grammatical patterns."""
    matched_id, matched_name = match_existing_customer(text, existing_customers)
    if matched_name:
        return matched_id, matched_name, [f"known_customer:{matched_name}"]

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
            # Tamil: "ரவி 500 ரூபாய் கடன் வாங்கினார்." / "ரவி திருப்பி கொடுத்தார்"
            r"^([\u0B80-\u0BFF]+(?:\s+[\u0B80-\u0BFF]+)?)\s+(?:₹|rs\.?|\d|கடன்|திருப்பி|திரும்ப)",
            # English/Tanglish at start: "Ravi paid back 200 rupees", "Ravi 500 kadan"
            r"^([A-Za-z][A-Za-z.'-]{1,30}(?:\s+[A-Za-z][A-Za-z.'-]{1,20})?)\s+(?:paid back|gave back|repaid|returned|settled|took|borrowed|owes|credit|kadan|₹|rs\.?|\d)",
            # Prepositional: "credit to Ravi", "received from Ravi", "to Karthik"
            r"(?:from|to)\s+([A-Za-z\u0B80-\u0BFF][A-Za-z\u0B80-\u0BFF.'-]{1,30})(?:\s|$|\.|,)",
        ]
        for pat in tx_patterns:
            m = re.search(pat, text.strip(), flags=re.IGNORECASE)
            if m:
                candidates.append(m.group(1).strip())

    for cand in candidates:
        cleaned = re.sub(r"[.,?!:;]+$", "", cand).strip()
        if TAMIL_CHAR_RE.search(cleaned):
            cleaned = _strip_tamil_dative(cleaned)
        tokens = [t.lower() for t in re.split(r"\s+", cleaned) if t]
        if not tokens:
            continue
        if all(tok in NON_NAME_WORDS for tok in tokens):
            continue
        # Reject single-token generic words
        if len(tokens) == 1 and tokens[0] in NON_NAME_WORDS:
            continue
        # Only return extracted candidate for credit/repayment/query unless explicitly matched known customer
        if is_query or tx_type in ("credit_given", "repayment"):
            formatted = cleaned if TAMIL_CHAR_RE.search(cleaned) else cleaned.title()
            return None, formatted, [f"extracted_customer:{formatted}"]

    return None, None, []


def is_query_transcript(text: str) -> tuple[bool, list[str]]:
    """Determine if transcript is a business question rather than a new transaction."""
    stripped = text.strip()
    clues: list[str] = []
    if stripped.endswith("?"):
        clues.append("question_mark")

    hits = _match_keywords(stripped, QUERY_TRIGGERS)
    clues.extend(f"query:{h}" for h in hits)

    # Phrases like "Total sales today" without a recording verb can be queries,
    # whereas "Today sales 2000 rupees" has an amount and no question trigger.
    amount, _ = extract_amount(stripped)
    if "?" in stripped or hits:
        # Careful: "What is today's total sales" has no amount; if someone writes
        # "Sold total 500 rupees" with an amount and no question word, it's a transaction.
        if amount is None or "?" in stripped or any(
            q in stripped.lower()
            for q in ("how much", "what is", "what's", "tell me", "show me", "எவ்வளவு", "எத்தனை", "evvalavu", "evlo")
        ):
            return True, clues

    return False, []


def classify_query(
    text: str, existing_customers: Iterable[tuple[int, str]]
) -> tuple[str, str, Optional[int], Optional[str]]:
    """Classify business query type, date scope, and optional customer."""
    lower = text.lower()

    date_scope = "today"
    if any(w in lower for w in ("yesterday", "nethu", "நேற்று")):
        date_scope = "yesterday"
    elif any(w in lower for w in ("all time", "overall", "so far", "total", "இதுவரை", "மொத்த")):
        if not any(w in lower for w in ("today", "innaiku", "இன்று", "இன்னைக்கு")):
            date_scope = "all"

    cid, cname, _ = extract_customer_name(text, existing_customers, tx_type=None, is_query=True)

    has_credit_word = bool(_match_keywords(text, CREDIT_KEYWORDS + ["balance", "owes", "owe", "pending", "baaki", "பாக்கி"]))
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


def build_clean_description(
    text: str, tx_type: Optional[str], customer_name: Optional[str]
) -> str:
    """Create a tidy default description from the dictated transcript."""
    cleaned = text.strip().rstrip(".!?")
    # Remove leading/trailing currency tokens for cleaner descriptions where possible
    simplified = re.sub(
        r"(?:₹|rs\.?|inr)\s*[0-9,]+(?:\.[0-9]{1,2})?|[0-9,]+(?:\.[0-9]{1,2})?\s*(?:/-|rupees?|rs\.?|inr|ரூபாய்|ரூ)",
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
    simplified = re.sub(r"\s+", " ", simplified).strip(" ,.-")

    if tx_type == "credit_given" and customer_name:
        return f"Credit given to {customer_name}" if not TAMIL_CHAR_RE.search(text) else f"{customer_name} - கடன்"
    if tx_type == "repayment" and customer_name:
        return f"Repayment from {customer_name}" if not TAMIL_CHAR_RE.search(text) else f"{customer_name} - கடன் திருப்பி"

    if simplified and len(simplified) >= 3:
        # Capitalize first letter for English/Tanglish
        if not TAMIL_CHAR_RE.search(simplified[0]):
            return simplified[0].upper() + simplified[1:]
        return simplified

    defaults = {
        "sale": "Daily sales",
        "expense": "Business expense",
        "credit_given": "Customer credit",
        "repayment": "Customer repayment",
    }
    return defaults.get(tx_type or "", cleaned or "Recorded transaction")


def parse_transcript(
    transcript: str,
    existing_customers: Iterable[tuple[int, str]] = (),
    language_hint: str = "auto",
    input_source: str = "wispr_flow",
    reference_date: Optional[date] = None,
) -> VoiceParseResponse:
    """Parse a dictated/entered transcript into either a reviewable draft or query intent."""
    raw = transcript.strip()
    detected_lang = detect_language(raw)
    if language_hint in ("en", "ta") and detected_lang == "en" and language_hint == "ta":
        # Respect user script reality; keep detected_lang honest
        pass

    query_flag, query_clues = is_query_transcript(raw)
    if query_flag:
        q_type, date_scope, cid, cname = classify_query(raw, existing_customers)
        return VoiceParseResponse(
            intent="query",
            transcript=raw,
            detected_language=detected_lang,  # type: ignore[arg-type]
            input_source=input_source,
            draft=None,
            answer=None,
            message=f"Interpreted as a business question ({q_type}).",
        )

    matched_clues: dict[str, list[str]] = {}

    tx_date, date_clues = extract_date(raw, reference_date=reference_date)
    if date_clues:
        matched_clues["date"] = date_clues

    amount, amount_clues = extract_amount(raw)
    if amount_clues:
        matched_clues["amount"] = amount_clues

    # Classify transaction type cleanly (repayment before credit_given!)
    repay_hits = _match_keywords(raw, REPAYMENT_KEYWORDS)
    credit_hits = _match_keywords(raw, CREDIT_KEYWORDS)
    expense_hits = _match_keywords(raw, EXPENSE_KEYWORDS)
    sale_hits = _match_keywords(raw, SALE_KEYWORDS)

    tx_type: Optional[str] = None
    if repay_hits:
        tx_type = "repayment"
        matched_clues["type"] = repay_hits
    elif credit_hits:
        tx_type = "credit_given"
        matched_clues["type"] = credit_hits
    elif expense_hits and not sale_hits:
        tx_type = "expense"
        matched_clues["type"] = expense_hits
    elif sale_hits and not expense_hits:
        tx_type = "sale"
        matched_clues["type"] = sale_hits
    elif expense_hits and sale_hits:
        # Ambiguous if both sale and expense keywords appear
        tx_type = "expense" if len(expense_hits) >= len(sale_hits) else "sale"
        matched_clues["type"] = expense_hits + sale_hits

    cid, cname, customer_clues = extract_customer_name(raw, existing_customers, tx_type=tx_type, is_query=False)
    if customer_clues:
        matched_clues["customer"] = customer_clues

    missing_fields: list[str] = []
    uncertain_fields: list[str] = []
    warnings: list[str] = []

    if tx_type is None:
        missing_fields.append("transaction_type")
        warnings.append(
            "Could not clearly determine if this is a Sale, Expense, Credit Given, or Repayment. Please select the type."
        )
    elif expense_hits and sale_hits:
        uncertain_fields.append("transaction_type")
        warnings.append("Both sales and expense words were detected. Please verify the transaction type.")

    if amount is None:
        missing_fields.append("amount")
        warnings.append("Amount could not be detected. Please enter the amount in rupees.")

    if tx_type in ("credit_given", "repayment") and not cname:
        missing_fields.append("customer_name")
        warnings.append("Customer name is missing. Please select or type the customer name.")

    description = build_clean_description(raw, tx_type, cname)

    if not missing_fields and not uncertain_fields:
        confidence = "high"
    elif tx_type is not None and (amount is not None or cname is not None):
        confidence = "medium"
    else:
        confidence = "low"

    draft = ParsedTransactionDraft(
        transaction_type=tx_type,  # type: ignore[arg-type]
        amount=amount,
        description=description,
        customer_name=cname,
        matched_customer_id=cid,
        transaction_date=tx_date,
        confidence=confidence,  # type: ignore[arg-type]
        missing_fields=missing_fields,
        uncertain_fields=uncertain_fields,
        warnings=warnings,
        matched_clues=matched_clues,
    )

    intent = "transaction" if (tx_type is not None or amount is not None) else "uncertain"
    msg = (
        "Transaction interpreted. Please review and confirm before saving."
        if not missing_fields
        else "Some details are missing or uncertain. Please complete the highlighted fields before saving."
    )

    return VoiceParseResponse(
        intent=intent,  # type: ignore[arg-type]
        transcript=raw,
        detected_language=detected_lang,  # type: ignore[arg-type]
        input_source=input_source,
        draft=draft,
        answer=None,
        message=msg,
    )
