"""Unit tests for the transparent bilingual English/Tamil/Tanglish voice parser."""

from datetime import date, timedelta

from app.parser import parse_transcript


REF_DATE = date(2026, 11, 27)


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
