"""Transaction CRUD, correction, audit-safe deletion, and duplicate protection."""

from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Transaction
from app.query_engine import _tx_to_out, get_or_create_customer
from app.schemas import TransactionCreate, TransactionOut, TransactionUpdate

router = APIRouter(prefix="/api/transactions", tags=["transactions"])


@router.get("", response_model=list[TransactionOut])
def list_transactions(
    transaction_type: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    customer_id: Optional[int] = Query(default=None),
    include_demo: bool = Query(default=True),
    limit: int = Query(default=200, ge=1, le=500),
    db: Session = Depends(get_db),
):
    """List saved transactions with optional filters."""
    stmt = select(Transaction).where(Transaction.is_deleted.is_(False))

    if transaction_type and transaction_type != "all":
        stmt = stmt.where(Transaction.transaction_type == transaction_type)
    if start_date:
        stmt = stmt.where(Transaction.transaction_date >= start_date)
    if end_date:
        stmt = stmt.where(Transaction.transaction_date <= end_date)
    if customer_id is not None:
        stmt = stmt.where(Transaction.customer_id == customer_id)
    if not include_demo:
        stmt = stmt.where(Transaction.is_demo.is_(False))
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Transaction.description.ilike(pattern),
                Transaction.customer_name_snapshot.ilike(pattern),
                Transaction.raw_transcript.ilike(pattern),
            )
        )

    stmt = stmt.order_by(Transaction.transaction_date.desc(), Transaction.id.desc()).limit(limit)
    rows = db.scalars(stmt).all()
    return [_tx_to_out(tx) for tx in rows]


@router.post("", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def create_transaction(payload: TransactionCreate, db: Session = Depends(get_db)):
    """Confirm and persist a reviewed transaction with duplicate-submission protection."""
    # 1. Idempotency key check
    if payload.client_request_id:
        existing_req = db.scalar(
            select(Transaction).where(Transaction.client_request_id == payload.client_request_id)
        )
        if existing_req:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate submission prevented: this draft has already been saved.",
            )

    customer = get_or_create_customer(
        db,
        customer_name=payload.customer_name,
        customer_id=payload.customer_id,
        is_demo=payload.is_demo,
    )

    # 2. Rapid identical submission guard when no unique client_request_id is provided
    if not payload.client_request_id:
        recent_cutoff = datetime.now(timezone.utc) - timedelta(seconds=10)
        recent_match = db.scalar(
            select(Transaction).where(
                Transaction.is_deleted.is_(False),
                Transaction.transaction_type == payload.transaction_type,
                Transaction.amount == round(payload.amount, 2),
                Transaction.description == payload.description,
                Transaction.transaction_date == payload.transaction_date,
                Transaction.customer_id == (customer.id if customer else None),
                Transaction.created_at >= recent_cutoff,
            )
        )
        if recent_match:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate submission prevented: an identical transaction was just saved.",
            )

    tx = Transaction(
        transaction_type=payload.transaction_type,
        amount=round(payload.amount, 2),
        description=payload.description,
        customer_id=customer.id if customer else None,
        customer_name_snapshot=customer.name if customer else payload.customer_name,
        transaction_date=payload.transaction_date,
        raw_transcript=payload.raw_transcript,
        input_source=payload.input_source,
        language=payload.language,
        client_request_id=payload.client_request_id,
        is_demo=payload.is_demo,
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    return _tx_to_out(tx)


@router.get("/{transaction_id}", response_model=TransactionOut)
def get_transaction(transaction_id: int, db: Session = Depends(get_db)):
    """Fetch a single saved transaction."""
    tx = db.get(Transaction, transaction_id)
    if not tx or tx.is_deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found.")
    return _tx_to_out(tx)


@router.put("/{transaction_id}", response_model=TransactionOut)
def update_transaction(
    transaction_id: int, payload: TransactionUpdate, db: Session = Depends(get_db)
):
    """Correct any field on a saved transaction and recalculate summaries automatically."""
    tx = db.get(Transaction, transaction_id)
    if not tx or tx.is_deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found.")

    new_type = payload.transaction_type or tx.transaction_type
    new_amount = round(payload.amount, 2) if payload.amount is not None else tx.amount
    new_description = payload.description if payload.description is not None else tx.description
    new_date = payload.transaction_date if payload.transaction_date is not None else tx.transaction_date

    if payload.clear_customer:
        new_customer = None
    elif payload.customer_id is not None or payload.customer_name is not None:
        new_customer = get_or_create_customer(
            db,
            customer_name=payload.customer_name,
            customer_id=payload.customer_id,
            is_demo=tx.is_demo,
        )
    else:
        new_customer = tx.customer

    if new_type in ("credit_given", "repayment") and new_customer is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Customer name is required for credit or repayment transactions.",
        )

    tx.transaction_type = new_type
    tx.amount = new_amount
    tx.description = new_description
    tx.transaction_date = new_date
    tx.customer_id = new_customer.id if new_customer else None
    tx.customer_name_snapshot = new_customer.name if new_customer else None

    db.commit()
    db.refresh(tx)
    return _tx_to_out(tx)


@router.delete("/{transaction_id}")
def soft_delete_transaction(
    transaction_id: int,
    confirm: bool = Query(default=False, description="Explicit confirmation required"),
    db: Session = Depends(get_db),
):
    """Audit-safe soft delete requiring explicit confirmation."""
    if not confirm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit confirmation (?confirm=true) is required before deleting a transaction.",
        )
    tx = db.get(Transaction, transaction_id)
    if not tx or tx.is_deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found.")

    tx.is_deleted = True
    tx.deleted_at = datetime.now(timezone.utc)
    db.commit()
    return {"status": "deleted", "id": transaction_id}
