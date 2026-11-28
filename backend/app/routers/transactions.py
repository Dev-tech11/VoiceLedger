"""Transaction CRUD, atomic partial-payment sales, correction, and duplicate protection."""

from datetime import date, datetime, timedelta, timezone
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Transaction, TransactionType
from app.query_engine import _tx_to_out, get_or_create_customer
from app.schemas import (
    PartialSaleCreate,
    PartialSaleOut,
    TransactionCreate,
    TransactionOut,
    TransactionUpdate,
)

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
        customer_phone=payload.customer_phone,
        is_demo=payload.is_demo,
    )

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

    amt = round(payload.amount, 2)
    tx = Transaction(
        transaction_type=payload.transaction_type,
        amount=amt,
        description=payload.description,
        customer_id=customer.id if customer else None,
        customer_name_snapshot=customer.name if customer else payload.customer_name,
        transaction_date=payload.transaction_date,
        raw_transcript=payload.raw_transcript,
        input_source=payload.input_source,
        language=payload.language,
        client_request_id=payload.client_request_id,
        sale_total_amount=amt if payload.transaction_type in ("sale", "credit_given", "repayment") else None,
        sale_received_amount=(
            amt if payload.transaction_type in ("sale", "repayment") else (0.0 if payload.transaction_type == "credit_given" else None)
        ),
        sale_balance_due=(
            amt if payload.transaction_type == "credit_given" else (0.0 if payload.transaction_type in ("sale", "repayment") else None)
        ),
        is_demo=payload.is_demo,
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    return _tx_to_out(tx)


@router.post("/partial-sale", response_model=PartialSaleOut, status_code=status.HTTP_201_CREATED)
def create_partial_sale(payload: PartialSaleCreate, db: Session = Depends(get_db)):
    """Atomically record received cash and remaining customer credit without double counting."""
    if payload.client_request_id:
        existing_req = db.scalar(
            select(Transaction).where(
                or_(
                    Transaction.client_request_id == payload.client_request_id,
                    Transaction.client_request_id == f"{payload.client_request_id}:cash",
                    Transaction.client_request_id == f"{payload.client_request_id}:credit",
                )
            )
        )
        if existing_req:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate submission prevented: this partial-payment sale has already been saved.",
            )

    total_amt = round(payload.total_amount, 2)
    received_amt = round(payload.received_amount, 2)
    balance_due = round(total_amt - received_amt, 2)

    customer = get_or_create_customer(
        db,
        customer_name=payload.customer_name,
        customer_id=payload.customer_id,
        customer_phone=payload.customer_phone,
        is_demo=payload.is_demo,
    )

    batch_id = f"ps-{uuid4().hex[:12]}"
    created_rows: list[Transaction] = []

    if received_amt > 0:
        cash_desc = (
            payload.description
            if balance_due == 0
            else f"{payload.description} (Cash received of ₹{total_amt:g})"
        )
        cash_tx = Transaction(
            transaction_type=TransactionType.SALE.value,
            amount=received_amt,
            description=cash_desc[:255],
            customer_id=customer.id if customer else None,
            customer_name_snapshot=customer.name if customer else payload.customer_name,
            transaction_date=payload.transaction_date,
            raw_transcript=payload.raw_transcript,
            input_source=payload.input_source,
            language=payload.language,
            client_request_id=(
                f"{payload.client_request_id}:cash" if payload.client_request_id else None
            ),
            batch_id=batch_id,
            sale_total_amount=total_amt,
            sale_received_amount=received_amt,
            sale_balance_due=balance_due,
            is_demo=payload.is_demo,
        )
        db.add(cash_tx)
        created_rows.append(cash_tx)

    if balance_due > 0:
        credit_desc = (
            payload.description
            if received_amt == 0
            else f"{payload.description} (Credit balance of ₹{total_amt:g})"
        )
        credit_tx = Transaction(
            transaction_type=TransactionType.CREDIT_GIVEN.value,
            amount=balance_due,
            description=credit_desc[:255],
            customer_id=customer.id if customer else None,
            customer_name_snapshot=customer.name if customer else payload.customer_name,
            transaction_date=payload.transaction_date,
            raw_transcript=payload.raw_transcript,
            input_source=payload.input_source,
            language=payload.language,
            client_request_id=(
                f"{payload.client_request_id}:credit" if payload.client_request_id else None
            ),
            batch_id=batch_id,
            sale_total_amount=total_amt,
            sale_received_amount=received_amt,
            sale_balance_due=balance_due,
            is_demo=payload.is_demo,
        )
        db.add(credit_tx)
        created_rows.append(credit_tx)

    db.commit()
    for row in created_rows:
        db.refresh(row)

    out_rows = [_tx_to_out(r) for r in created_rows]
    return PartialSaleOut(
        batch_id=batch_id,
        total_amount=total_amt,
        received_amount=received_amt,
        balance_due=balance_due,
        primary_transaction=out_rows[0],
        created_transactions=out_rows,
    )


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
            customer_phone=payload.customer_phone,
            is_demo=tx.is_demo,
        )
    else:
        new_customer = tx.customer
        if new_customer and payload.customer_phone:
            new_customer.phone = payload.customer_phone.strip()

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
