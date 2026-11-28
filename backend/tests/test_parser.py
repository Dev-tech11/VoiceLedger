"""Unit and regression tests for the transparent bilingual English/Tamil/Tanglish voice parser."""

from datetime import date, timedelta

from app.parser import parse_transcript


REF_DATE = date(2026, 11, 29)


def test_parse_english_sales():
    res = parse_transcript("Today sales 2000 rupees.", reference_date=REF_DATE)
    assert res.intent == "transaction"
    assert res.draft is not None
    assert res.draft.transaction_type == "sale"
    assert res.draft.amount == 2000.0
    assert res.draft.transaction_date == REF_DATE
    assert res.draft.missing_fields == []
    assert res.draft.confidence == "high"


def test_parse_tanglish_expense():
    res = parse_transcript("Innaiku 500 rupees petrol expense.", reference_date=REF_DATE)
    assert res.intent == "transaction"
    assert res.detected_language == "mixed"
    assert res.draft is not None
    assert res.draft.transaction_type == "expense"
    assert res.draft.amount == 500.0
    assert res.draft.transaction_date == REF_DATE
    assert "Petrol" in res.draft.description
    assert res.draft.missing_fields == []


def test_parse_tamil_credit_given():
    res = parse_transcript("ரவி 500 ரூபாய் கடன் வாங்கினார்.", reference_date=REF_DATE)
    assert res.intent == "transaction"
    assert res.detected_language == "ta"
    assert res.draft is not None
    assert res.draft.transaction_type == "credit_given"
    assert res.draft.amount == 500.0
    assert res.draft.customer_name == "ரவி"
    assert res.draft.missing_fields == []


def test_parse_english_repayment():
    res = parse_transcript("Ravi paid back 200 rupees.", reference_date=REF_DATE)
    assert res.intent == "transaction"
    assert res.draft is not None
    assert res.draft.transaction_type == "repayment"
    assert res.draft.amount == 200.0
    assert res.draft.customer_name == "Ravi"
    assert res.draft.missing_fields == []


def test_quantity_versus_currency_amount():
    res = parse_transcript("Ravi bought 2 kg rice for 120 rupees.", reference_date=REF_DATE)
    assert res.intent == "transaction"
    assert res.draft is not None
    assert res.draft.transaction_type == "sale"
    assert res.draft.amount == 120.0
    assert res.draft.customer_name == "Ravi"
    assert "2 kg rice" in res.draft.description.lower()
    assert "amount" not in res.draft.uncertain_fields


def test_tamil_colloquial_quantity_vs_currency_regression():
    res = parse_transcript(
        "சக்தி இரண்டு கிலோ தக்காளி வாங்கிட்டு 100 ரூபீஸ் கையில் கொடுத்தார்",
        reference_date=REF_DATE,
    )
    assert res.intent == "transaction"
    assert res.detected_language == "ta"
    assert res.draft is not None
    assert res.draft.transaction_type == "sale"
    assert res.draft.amount == 100.0
    assert res.draft.customer_name == "சக்தி"
    assert res.draft.description == "2 kg tomatoes"
    assert res.draft.missing_fields == []
    assert "amount" not in res.draft.uncertain_fields


def test_english_spoken_quantity_and_tamil_currency_variants():
    r_en = parse_transcript(
        "Sakthi bought two kg tomatoes and paid 100 rupees cash",
        reference_date=REF_DATE,
    )
    assert r_en.draft is not None
    assert r_en.draft.transaction_type == "sale"
    assert r_en.draft.amount == 100.0
    assert r_en.draft.customer_name == "Sakthi"
    assert "2 kg tomatoes" in r_en.draft.description.lower() or "two kg tomatoes" in r_en.draft.description.lower()

    for phrase in (
        "சக்தி 100 ரூபா காசு கொடுத்தார்",
        "சக்தி 100 ருபீஸ் கையில் கொடுத்தார்",
        "சக்தி 100 ரூபாய் காசு கொடுத்தார்",
    ):
        r_ta = parse_transcript(phrase, reference_date=REF_DATE)
        assert r_ta.draft is not None
        assert r_ta.draft.transaction_type == "sale"
        assert r_ta.draft.amount == 100.0
        assert r_ta.draft.customer_name == "சக்தி"


def test_ambiguous_transcript_requests_clarification():
    res = parse_transcript("Ravi 200 rupees", reference_date=REF_DATE)
    assert res.intent == "uncertain"
    assert res.draft is not None
    assert res.draft.transaction_type is None
    assert res.draft.amount == 200.0
    assert res.draft.customer_name == "Ravi"
    assert "transaction_type" in res.draft.missing_fields
    assert any("Clarification needed" in w for w in res.draft.warnings)


def test_raghul_misrecognized_as_ragon_phonetic_and_alternatives():
    existing = [(1, "Raghul", "9876543210"), (2, "Ravi", None)]
    res = parse_transcript(
        "Ragon 500 rupees credit",
        existing_customers=existing,
        alternatives=["Raghul 500 rupees credit"],
        recognition_confidence=0.65,
        reference_date=REF_DATE,
    )
    assert res.draft is not None
    # Never silently overwrites customer identity
    assert res.draft.customer_name == "Ragon"
    assert res.draft.matched_customer_id is None
    assert any(s.name == "Raghul" for s in res.draft.suggested_customers)
    assert any(c.suggested_text == "Raghul" for c in res.draft.possible_corrections)
    assert "customer_name" in res.draft.uncertain_fields


def test_tamil_english_cross_script_suggestion_and_confirmed_alias():
    existing = [(1, "Raghul", None), (2, "Ravi", None)]
    # Without confirmed alias, ராகுல் suggests Raghul without silent merge
    unconfirmed = parse_transcript("ராகுல் 300 ரூபாய் கடன் வாங்கினார்.", existing_customers=existing)
    assert unconfirmed.draft is not None
    assert any(s.name == "Raghul" for s in unconfirmed.draft.suggested_customers)

    # With confirmed alias, ராகுல் resolves to Raghul cleanly
    confirmed = parse_transcript(
        "ராகுல் 300 ரூபாய் கடன் வாங்கினார்.",
        existing_customers=existing,
        confirmed_aliases=[("ராகுல்", 1, "Raghul", None)],
    )
    assert confirmed.draft is not None
    assert confirmed.draft.matched_customer_id == 1
    assert confirmed.draft.customer_name == "Raghul"
    assert confirmed.draft.matched_alias == "ராகுல்"


def test_parse_indian_numbers_thousands_and_lakhs():
    r1 = parse_transcript("Today sales 1,25,000 rupees.", reference_date=REF_DATE)
    assert r1.draft is not None and r1.draft.amount == 125000.0

    r2 = parse_transcript("Today sales two thousand five hundred rupees.", reference_date=REF_DATE)
    assert r2.draft is not None and r2.draft.amount == 2500.0

    r3 = parse_transcript("Today sales 1.5 lakh rupees.", reference_date=REF_DATE)
    assert r3.draft is not None and r3.draft.amount == 150000.0

    r4 = parse_transcript("ரவி இரண்டாயிரத்து ஐநூறு ரூபாய் கடன் வாங்கினார்.", reference_date=REF_DATE)
    assert r4.draft is not None and r4.draft.amount == 2500.0


def test_parse_partial_payment_and_invoice_request():
    res = parse_transcript(
        "Make invoice for Ravi sold goods 1000 rupees, paid 400 cash.",
        reference_date=REF_DATE,
    )
    assert res.draft is not None
    assert res.draft.transaction_type == "partial_sale"
    assert res.draft.total_amount == 1000.0
    assert res.draft.received_amount == 400.0
    assert res.draft.balance_due == 600.0
    assert res.draft.customer_name == "Ravi"
    assert res.draft.suggest_invoice is True


def test_parse_yesterday_date_not_confused_with_amount():
    res = parse_transcript("Yesterday 2026-11-28 tea snacks expense 150", reference_date=REF_DATE)
    assert res.draft is not None
    assert res.draft.transaction_type == "expense"
    assert res.draft.amount == 150.0
    assert res.draft.transaction_date == REF_DATE - timedelta(days=1)


def test_parse_missing_amount_and_customer_highlighted():
    res = parse_transcript("Credit given", reference_date=REF_DATE)
    assert res.draft is not None
    assert res.draft.transaction_type == "credit_given"
    assert res.draft.amount is None
    assert res.draft.customer_name is None
    assert "amount" in res.draft.missing_fields
    assert "customer_name" in res.draft.missing_fields
    assert res.draft.confidence == "low"


def test_parse_queries_english_and_tamil():
    q1 = parse_transcript("How much did I earn today?", reference_date=REF_DATE)
    assert q1.intent == "query"

    q2 = parse_transcript("ரவி எவ்வளவு கடன் வாங்கியிருக்கிறார்?", reference_date=REF_DATE)
    assert q2.intent == "query"
    assert q2.detected_language == "ta"
