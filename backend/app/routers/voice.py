"""Voice transcript parsing and database-backed question answering endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Customer
from app.parser import parse_transcript
from app.query_engine import answer_business_query
from app.schemas import VoiceAnswer, VoiceParseRequest, VoiceParseResponse, VoiceQueryRequest

router = APIRouter(prefix="/api/voice", tags=["voice"])


@router.post("/parse", response_model=VoiceParseResponse)
def parse_voice_transcript(
    payload: VoiceParseRequest, db: Session = Depends(get_db)
):
    """Parse dictated/entered transcript into an editable transaction draft or live DB answer."""
    existing_customers = db.execute(select(Customer.id, Customer.name, Customer.phone)).all()
    parsed = parse_transcript(
        transcript=payload.transcript,
        existing_customers=existing_customers,
        language_hint=payload.language,
        input_source=payload.input_source,
        reference_date=payload.reference_date,
    )

    if parsed.intent == "query":
        parsed.answer = answer_business_query(
            db, question=payload.transcript, reference_date=payload.reference_date
        )

    return parsed


@router.post("/query", response_model=VoiceAnswer)
def query_ledger_by_voice(
    payload: VoiceQueryRequest, db: Session = Depends(get_db)
):
    """Answer a natural-language business question strictly from saved SQLite records."""
    return answer_business_query(
        db, question=payload.question, reference_date=payload.reference_date
    )
