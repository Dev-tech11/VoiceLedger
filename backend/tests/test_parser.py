"""Unit tests for the transparent bilingual English/Tamil/Tanglish voice parser."""

from datetime import date, timedelta

from app.parser import parse_transcript


REF_DATE = date(2026, 11, 28)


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


def test_parse_customer_suggestion_without_silent_overwrite():
    existing = [(1, "Ravi", "9876543210")]
    res = parse_transcript("Ravii paid back 200 rupees.", existing_customers=existing, reference_date=REF_DATE)
    assert res.draft is not None
    assert res.draft.customer_name == "Ravii"
    assert res.draft.matched_customer_id is None
    assert len(res.draft.suggested_customers) == 1
    assert res.draft.suggested_customers[0].name == "Ravi"
    assert "customer_name" in res.draft.uncertain_fields


def test_parse_yesterday_date_not_confused_with_amount():
    res = parse_transcript("Yesterday 2026-11-26 tea snacks expense 150", reference_date=REF_DATE)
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
