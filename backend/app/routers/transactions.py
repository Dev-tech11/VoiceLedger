"""Transaction CRUD, atomic partial-payment sales, repayment validation, and invoice sync."""

from datetime import date, datetime, timedelta, timezone
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import Customer, Transaction, TransactionType
from app.query_engine import (
    _tx_to_out,
    get_customer_outstanding_balance,
    get_or_create_customer,
    sync_invoices_for_transaction_or_batch,
)
from app.schemas import (
    PartialSaleCreate,
    PartialSaleOut,
    PartialSaleUpdate,
    TransactionCreate,
    TransactionOut,
    TransactionUpdate,
)
from app.session import enforce_session_quota, get_session_id

router = APIRouter(prefix="/api/transactions", tags=["transactions"])


def _validate_repayment_balance(
    db: Session,
    customer: Optional[Customer],
    repayment_amount: float,
    session_id: str,
    exclude_transaction_id: Optional[int] = None,
) -> None:
    if not customer:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Customer name is required for repayment transactions.",
        )
    outstanding = get_customer_outstanding_balance(
        db,
        customer.id,
        exclude_transaction_id=exclude_transaction_id,
        session_id=session_id,
    )
    if outstanding <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"{customer.name} currently has ₹0 outstanding credit. "
                "Record cash without pending credit as a Cash Sale instead."
            ),
        )
    if round(repayment_amount, 2) > round(outstanding, 2):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                f"Repayment of ₹{repayment_amount:g} exceeds {customer.name}'s "
                f"outstanding credit of ₹{outstanding:g}. Please correct the amount."
            ),
        )


def _sync_standalone_metadata(tx: Transaction) -> None:
    amt = round(tx.amount, 2)
    if tx.transaction_type in (TransactionType.SALE.value, TransactionType.REPAYMENT.value):
        tx.sale_total_amount = amt
        tx.sale_received_amount = amt
        tx.sale_balance_due = 0.0
    elif tx.transaction_type == TransactionType.CREDIT_GIVEN.value:
        tx.sale_total_amount = amt
        tx.sale_received_amount = 0.0
        tx.sale_balance_due = amt
    else:
        tx.sale_total_amount = None
        tx.sale_received_amount = None
        tx.sale_balance_due = None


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
    session_id: str = Depends(get_session_id),
):
    """List saved transactions for the active session with optional filters."""
    stmt = select(Transaction).where(
        Transaction.session_id == session_id, Transaction.is_deleted.is_(False)
    )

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
def create_transaction(
    payload: TransactionCreate,
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Confirm and persist a reviewed transaction with duplicate and repayment validation."""
    if payload.client_request_id:
        existing_req = db.scalar(
            select(Transaction).where(
                Transaction.session_id == session_id,
                Transaction.client_request_id == payload.client_request_id,
            )
        )
        if existing_req:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate submission prevented: this draft has already been saved.",
            )

    enforce_session_quota(
        db,
        Transaction,
        session_id,
        settings.DEMO_MAX_TRANSACTIONS_PER_SESSION,
        "transactions",
    )

    customer = get_or_create_customer(
        db,
        customer_name=payload.customer_name,
        customer_id=payload.customer_id,
        customer_phone=payload.customer_phone,
        is_demo=payload.is_demo,
        session_id=session_id,
    )

    if payload.transaction_type == TransactionType.REPAYMENT.value:
        _validate_repayment_balance(db, customer, payload.amount, session_id=session_id)

    if not payload.client_request_id:
        recent_cutoff = datetime.now(timezone.utc) - timedelta(seconds=10)
        recent_match = db.scalar(
            select(Transaction).where(
                Transaction.session_id == session_id,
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
        session_id=session_id,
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
        is_demo=payload.is_demo,
    )
    _sync_standalone_metadata(tx)
    db.add(tx)
    db.commit()
    db.refresh(tx)
    return _tx_to_out(tx)


@router.post("/partial-sale", response_model=PartialSaleOut, status_code=status.HTTP_201_CREATED)
def create_partial_sale(
    payload: PartialSaleCreate,
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Atomically record received cash and remaining customer credit without double counting."""
    if payload.client_request_id:
        existing_req = db.scalar(
            select(Transaction).where(
                Transaction.session_id == session_id,
                or_(
                    Transaction.client_request_id == payload.client_request_id,
                    Transaction.client_request_id == f"{payload.client_request_id}:cash",
                    Transaction.client_request_id == f"{payload.client_request_id}:credit",
                ),
            )
        )
        if existing_req:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Duplicate submission prevented: this partial-payment sale has already been saved.",
            )

    enforce_session_quota(
        db,
        Transaction,
        session_id,
        settings.DEMO_MAX_TRANSACTIONS_PER_SESSION,
        "transactions",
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
        session_id=session_id,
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
            session_id=session_id,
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
            session_id=session_id,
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


@router.put("/partial-sale/{batch_id}", response_model=PartialSaleOut)
def update_partial_sale_batch(
    batch_id: str,
    payload: PartialSaleUpdate,
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Atomically update a linked partial-payment sale batch and sync its linked invoice."""
    batch_rows = db.scalars(
        select(Transaction).where(
            Transaction.session_id == session_id,
            Transaction.batch_id == batch_id,
            Transaction.is_deleted.is_(False),
        )
    ).all()
    if not batch_rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Linked partial-payment batch not found.",
        )

    total_amt = round(payload.total_amount, 2)
    received_amt = round(payload.received_amount, 2)
    balance_due = round(total_amt - received_amt, 2)

    customer = get_or_create_customer(
        db,
        customer_name=payload.customer_name,
        customer_id=payload.customer_id,
        customer_phone=payload.customer_phone,
        is_demo=batch_rows[0].is_demo,
        session_id=session_id,
    )

    cash_leg = next(
        (r for r in batch_rows if r.transaction_type == TransactionType.SALE.value), None
    )
    credit_leg = next(
        (r for r in batch_rows if r.transaction_type == TransactionType.CREDIT_GIVEN.value), None
    )

    template = batch_rows[0]
    active_rows: list[Transaction] = []

    if received_amt > 0:
        cash_desc = (
            payload.description.strip()
            if balance_due == 0
            else f"{payload.description.strip()} (Cash received of ₹{total_amt:g})"
        )[:255]
        if cash_leg is None:
            cash_leg = Transaction(
                session_id=session_id,
                transaction_type=TransactionType.SALE.value,
                amount=received_amt,
                description=cash_desc,
                customer_id=customer.id if customer else None,
                customer_name_snapshot=customer.name if customer else payload.customer_name,
                transaction_date=payload.transaction_date,
                raw_transcript=template.raw_transcript,
                input_source=template.input_source,
                language=template.language,
                batch_id=batch_id,
                is_demo=template.is_demo,
            )
            db.add(cash_leg)
        else:
            cash_leg.amount = received_amt
            cash_leg.description = cash_desc
            cash_leg.customer_id = customer.id if customer else None
            cash_leg.customer_name_snapshot = customer.name if customer else payload.customer_name
            cash_leg.transaction_date = payload.transaction_date
        cash_leg.sale_total_amount = total_amt
        cash_leg.sale_received_amount = received_amt
        cash_leg.sale_balance_due = balance_due
        active_rows.append(cash_leg)
    elif cash_leg is not None:
        cash_leg.is_deleted = True
        cash_leg.deleted_at = datetime.now(timezone.utc)

    if balance_due > 0:
        credit_desc = (
            payload.description.strip()
            if received_amt == 0
            else f"{payload.description.strip()} (Credit balance of ₹{total_amt:g})"
        )[:255]
        if credit_leg is None:
            credit_leg = Transaction(
                session_id=session_id,
                transaction_type=TransactionType.CREDIT_GIVEN.value,
                amount=balance_due,
                description=credit_desc,
                customer_id=customer.id if customer else None,
                customer_name_snapshot=customer.name if customer else payload.customer_name,
                transaction_date=payload.transaction_date,
                raw_transcript=template.raw_transcript,
                input_source=template.input_source,
                language=template.language,
                batch_id=batch_id,
                is_demo=template.is_demo,
            )
            db.add(credit_leg)
        else:
            credit_leg.amount = balance_due
            credit_leg.description = credit_desc
            credit_leg.customer_id = customer.id if customer else None
            credit_leg.customer_name_snapshot = customer.name if customer else payload.customer_name
            credit_leg.transaction_date = payload.transaction_date
        credit_leg.sale_total_amount = total_amt
        credit_leg.sale_received_amount = received_amt
        credit_leg.sale_balance_due = balance_due
        active_rows.append(credit_leg)
    elif credit_leg is not None:
        credit_leg.is_deleted = True
        credit_leg.deleted_at = datetime.now(timezone.utc)

    db.flush()
    sync_invoices_for_transaction_or_batch(db, active_rows[0])
    db.commit()
    for row in active_rows:
        db.refresh(row)

    out_rows = [_tx_to_out(r) for r in active_rows]
    return PartialSaleOut(
        batch_id=batch_id,
        total_amount=total_amt,
        received_amount=received_amt,
        balance_due=balance_due,
        primary_transaction=out_rows[0],
        created_transactions=out_rows,
    )


@router.delete("/partial-sale/{batch_id}")
def delete_partial_sale_batch(
    batch_id: str,
    confirm: bool = Query(default=False),
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Atomically soft-delete all transactions in a partial-payment batch and void linked invoices."""
    if not confirm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit confirmation (?confirm=true) is required before deleting a linked batch.",
        )
    batch_rows = db.scalars(
        select(Transaction).where(
            Transaction.session_id == session_id,
            Transaction.batch_id == batch_id,
            Transaction.is_deleted.is_(False),
        )
    ).all()
    if not batch_rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Linked partial-payment batch not found.",
        )

    now = datetime.now(timezone.utc)
    for row in batch_rows:
        row.is_deleted = True
        row.deleted_at = now
    db.flush()
    sync_invoices_for_transaction_or_batch(db, batch_rows[0])
    db.commit()
    return {"status": "deleted", "batch_id": batch_id, "deleted_count": len(batch_rows)}


@router.get("/{transaction_id}", response_model=TransactionOut)
def get_transaction(
    transaction_id: int,
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Fetch a single saved transaction scoped to the active session."""
    tx = db.scalar(
        select(Transaction).where(
            Transaction.id == transaction_id, Transaction.session_id == session_id
        )
    )
    if not tx or tx.is_deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found.")
    return _tx_to_out(tx)


@router.put("/{transaction_id}", response_model=TransactionOut)
def update_transaction(
    transaction_id: int,
    payload: TransactionUpdate,
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Correct any field on a saved transaction, recalculate linked totals, and sync invoices."""
    tx = db.scalar(
        select(Transaction).where(
            Transaction.id == transaction_id, Transaction.session_id == session_id
        )
    )
    if not tx or tx.is_deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found.")

    siblings: list[Transaction] = []
    if tx.batch_id:
        siblings = list(
            db.scalars(
                select(Transaction).where(
                    Transaction.session_id == session_id,
                    Transaction.batch_id == tx.batch_id,
                    Transaction.is_deleted.is_(False),
                    Transaction.id != tx.id,
                )
            ).all()
        )

    new_type = payload.transaction_type or tx.transaction_type
    if siblings and new_type != tx.transaction_type:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Cannot change the transaction type of a single leg inside a linked partial-payment sale. "
                "Edit the partial-payment sale amounts together or delete the linked batch."
            ),
        )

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
            session_id=session_id,
        )
    else:
        new_customer = tx.customer
        if new_customer and payload.customer_phone:
            new_customer.phone = payload.customer_phone.strip()

    if (
        new_type in (TransactionType.CREDIT_GIVEN.value, TransactionType.REPAYMENT.value)
        and new_customer is None
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Customer name is required for credit or repayment transactions.",
        )

    if new_type == TransactionType.REPAYMENT.value:
        _validate_repayment_balance(
            db,
            new_customer,
            new_amount,
            session_id=session_id,
            exclude_transaction_id=tx.id,
        )

    tx.transaction_type = new_type
    tx.amount = new_amount
    tx.description = new_description
    tx.transaction_date = new_date
    tx.customer_id = new_customer.id if new_customer else None
    tx.customer_name_snapshot = new_customer.name if new_customer else None

    if siblings:
        all_batch = [tx] + siblings
        cash_amt = round(
            sum(r.amount for r in all_batch if r.transaction_type == TransactionType.SALE.value),
            2,
        )
        credit_amt = round(
            sum(
                r.amount
                for r in all_batch
                if r.transaction_type == TransactionType.CREDIT_GIVEN.value
            ),
            2,
        )
        total_amt = round(cash_amt + credit_amt, 2)
        for row in all_batch:
            row.sale_total_amount = total_amt
            row.sale_received_amount = cash_amt
            row.sale_balance_due = credit_amt
            row.transaction_date = new_date
            row.customer_id = new_customer.id if new_customer else None
            row.customer_name_snapshot = new_customer.name if new_customer else None
    else:
        _sync_standalone_metadata(tx)

    db.flush()
    sync_invoices_for_transaction_or_batch(db, tx)
    db.commit()
    db.refresh(tx)
    return _tx_to_out(tx)


@router.delete("/{transaction_id}")
def soft_delete_transaction(
    transaction_id: int,
    confirm: bool = Query(default=False, description="Explicit confirmation required"),
    delete_batch: bool = Query(
        default=False,
        description="Delete entire linked partial-payment batch atomically if present",
    ),
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Audit-safe soft delete requiring explicit confirmation and batch/invoice safety."""
    if not confirm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit confirmation (?confirm=true) is required before deleting a transaction.",
        )
    tx = db.scalar(
        select(Transaction).where(
            Transaction.id == transaction_id, Transaction.session_id == session_id
        )
    )
    if not tx or tx.is_deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found.")

    siblings: list[Transaction] = []
    if tx.batch_id:
        siblings = list(
            db.scalars(
                select(Transaction).where(
                    Transaction.session_id == session_id,
                    Transaction.batch_id == tx.batch_id,
                    Transaction.is_deleted.is_(False),
                    Transaction.id != tx.id,
                )
            ).all()
        )

    if siblings and not delete_batch:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "This transaction is linked to a partial-payment sale batch. "
                "Confirm batch deletion (?confirm=true&delete_batch=true) to delete both cash and credit entries together."
            ),
        )

    now = datetime.now(timezone.utc)
    tx.is_deleted = True
    tx.deleted_at = now
    for sib in siblings:
        sib.is_deleted = True
        sib.deleted_at = now

    db.flush()
    sync_invoices_for_transaction_or_batch(db, tx)
    db.commit()
    return {"status": "deleted", "id": transaction_id, "batch_deleted": bool(siblings)}
