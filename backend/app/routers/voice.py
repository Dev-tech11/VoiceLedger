"""Voice transcript parsing, remembered vocabulary corrections, and database-backed QA."""

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Customer, CustomerAlias, VocabularyCorrection
from app.parser import normalize_name, parse_transcript
from app.query_engine import answer_business_query
from app.schemas import (
    VocabularyCorrectionCreate,
    VocabularyCorrectionOut,
    VoiceAnswer,
    VoiceParseRequest,
    VoiceParseResponse,
    VoiceQueryRequest,
)

router = APIRouter(prefix="/api/voice", tags=["voice"])


@router.post("/parse", response_model=VoiceParseResponse)
def parse_voice_transcript(
    payload: VoiceParseRequest, db: Session = Depends(get_db)
):
    """Parse dictated/entered transcript using customers, confirmed aliases, and remembered terms."""
    existing_customers = db.execute(select(Customer.id, Customer.name, Customer.phone)).all()
    alias_rows = db.execute(
        select(CustomerAlias.alias, Customer.id, Customer.name, Customer.phone).join(
            Customer, CustomerAlias.customer_id == Customer.id
        )
    ).all()
    vocab_rows = db.execute(
        select(
            VocabularyCorrection.spoken_phrase,
            VocabularyCorrection.corrected_phrase,
            VocabularyCorrection.category,
        )
    ).all()

    parsed = parse_transcript(
        transcript=payload.transcript,
        existing_customers=existing_customers,
        language_hint=payload.language,
        input_source=payload.input_source,
        reference_date=payload.reference_date,
        confirmed_aliases=alias_rows,
        learned_vocab=vocab_rows,
        alternatives=payload.alternatives,
        recognition_confidence=payload.recognition_confidence,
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


@router.get("/vocabulary", response_model=list[VocabularyCorrectionOut])
def list_vocabulary_corrections(db: Session = Depends(get_db)):
    """List explicitly confirmed vocabulary corrections."""
    return list(
        db.scalars(
            select(VocabularyCorrection).order_by(VocabularyCorrection.use_count.desc())
        ).all()
    )


@router.post("/vocabulary", response_model=VocabularyCorrectionOut, status_code=status.HTTP_201_CREATED)
def save_vocabulary_correction(
    payload: VocabularyCorrectionCreate, db: Session = Depends(get_db)
):
    """Remember a user-confirmed spoken-to-corrected phrase mapping."""
    spoken = " ".join(payload.spoken_phrase.strip().split())
    corrected = " ".join(payload.corrected_phrase.strip().split())
    norm_spoken = normalize_name(spoken)

    existing = db.scalar(
        select(VocabularyCorrection).where(
            VocabularyCorrection.normalized_spoken == norm_spoken
        )
    )
    if existing:
        existing.corrected_phrase = corrected
        existing.category = payload.category
        existing.use_count += 1
        db.commit()
        db.refresh(existing)
        return existing

    row = VocabularyCorrection(
        spoken_phrase=spoken,
        normalized_spoken=norm_spoken,
        corrected_phrase=corrected,
        category=payload.category,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row
