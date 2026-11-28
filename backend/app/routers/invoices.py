"""Invoice generation and persistent searchable invoice history endpoints."""

from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AppSetting, Invoice, Transaction
from app.query_engine import get_or_create_customer
from app.schemas import InvoiceCreate, InvoiceOut

router = APIRouter(prefix="/api/invoices", tags=["invoices"])


def _next_invoice_number(db: Session, inv_date: date) -> str:
    prefix = f"INV-{inv_date.strftime('%Y%m%d')}-"
    existing_count = db.scalar(
        select(func.count(Invoice.id)).where(Invoice.invoice_number.like(f"{prefix}%"))
    ) or 0
    seq = existing_count + 1
    while True:
        candidate = f"{prefix}{seq:04d}"
        clash = db.scalar(select(Invoice.id).where(Invoice.invoice_number == candidate))
        if clash is None:
            return candidate
        seq += 1


@router.get("", response_model=list[InvoiceOut])
def list_invoices(
    search: Optional[str] = Query(default=None),
    customer_id: Optional[int] = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
    db: Session = Depends(get_db),
):
    """List persistent generated invoices with optional search."""
    stmt = select(Invoice)
    if customer_id is not None:
        stmt = stmt.where(Invoice.customer_id == customer_id)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Invoice.invoice_number.ilike(pattern),
                Invoice.customer_name.ilike(pattern),
                Invoice.customer_phone.ilike(pattern),
                Invoice.description.ilike(pattern),
            )
        )
    stmt = stmt.order_by(Invoice.invoice_date.desc(), Invoice.id.desc()).limit(limit)
    return list(db.scalars(stmt).all())


@router.get("/by-transaction/{transaction_id}", response_model=InvoiceOut)
def get_invoice_by_transaction(transaction_id: int, db: Session = Depends(get_db)):
    """Fetch existing invoice linked to a saved transaction or its partial-sale batch."""
    tx = db.get(Transaction, transaction_id)
    if not tx or tx.is_deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found.")

    inv = db.scalar(select(Invoice).where(Invoice.transaction_id == transaction_id))
    if not inv and tx.batch_id:
        inv = db.scalar(select(Invoice).where(Invoice.batch_id == tx.batch_id))
    if not inv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found for transaction.")
    return inv


@router.get("/{invoice_id}", response_model=InvoiceOut)
def get_invoice(invoice_id: int, db: Session = Depends(get_db)):
    """Get a single invoice by ID."""
    inv = db.get(Invoice, invoice_id)
    if not inv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found.")
    return inv


@router.post("", response_model=InvoiceOut, status_code=status.HTTP_201_CREATED)
def create_or_get_invoice(payload: InvoiceCreate, db: Session = Depends(get_db)):
    """Generate a persistent invoice from a saved transaction without creating duplicate transactions."""
    setting = db.get(AppSetting, 1)
    business_name = setting.business_name if setting else "Sri Lakshmi Kirana Store"

    tx: Optional[Transaction] = None
    if payload.transaction_id is not None:
        tx = db.get(Transaction, payload.transaction_id)
        if not tx or tx.is_deleted:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Linked transaction not found."
            )
        if tx.transaction_type == "expense":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invoices cannot be generated for business expense entries.",
            )

        existing_inv = db.scalar(select(Invoice).where(Invoice.transaction_id == tx.id))
        if not existing_inv and tx.batch_id:
            existing_inv = db.scalar(select(Invoice).where(Invoice.batch_id == tx.batch_id))
        if existing_inv:
            # Allow enriching customer name/phone on existing invoice without creating duplicates
            if payload.customer_name and payload.customer_name.strip():
                existing_inv.customer_name = payload.customer_name.strip()
            if payload.customer_phone is not None:
                existing_inv.customer_phone = payload.customer_phone.strip() or None
            if payload.description and payload.description.strip():
                existing_inv.description = payload.description.strip()
            db.commit()
            db.refresh(existing_inv)
            return existing_inv

    if tx is not None:
        inv_date = payload.invoice_date or tx.transaction_date
        total_amt = round(
            payload.total_amount
            if payload.total_amount is not None
            else (tx.sale_total_amount if tx.sale_total_amount is not None else tx.amount),
            2,
        )
        if payload.received_amount is not None:
            received_amt = round(payload.received_amount, 2)
        elif tx.sale_received_amount is not None:
            received_amt = round(tx.sale_received_amount, 2)
        elif tx.transaction_type in ("sale", "repayment"):
            received_amt = round(tx.amount, 2)
        else:
            received_amt = 0.0

        balance_due = round(max(0.0, total_amt - received_amt), 2)
        cust_name = (
            (payload.customer_name or "").strip()
            or (tx.customer.name if tx.customer else None)
            or tx.customer_name_snapshot
            or "Walk-in Customer"
        )
        cust_phone = (
            payload.customer_phone.strip()
            if payload.customer_phone and payload.customer_phone.strip()
            else (tx.customer.phone if tx.customer else None)
        )
        description = (payload.description or "").strip() or tx.description
        cust_obj = tx.customer
        if not cust_obj and cust_name != "Walk-in Customer":
            cust_obj = get_or_create_customer(
                db, customer_name=cust_name, customer_phone=cust_phone, is_demo=tx.is_demo
            )
        elif cust_obj and cust_phone and not cust_obj.phone:
            cust_obj.phone = cust_phone

        inv = Invoice(
            invoice_number=_next_invoice_number(db, inv_date),
            transaction_id=tx.id,
            batch_id=tx.batch_id,
            business_name=business_name,
            customer_id=cust_obj.id if cust_obj else None,
            customer_name=cust_name,
            customer_phone=cust_phone,
            description=description,
            invoice_date=inv_date,
            total_amount=total_amt,
            received_amount=received_amt,
            balance_due=balance_due,
            raw_transcript=tx.raw_transcript,
            is_demo=tx.is_demo,
        )
    else:
        if payload.total_amount is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="total_amount or transaction_id is required to generate an invoice.",
            )
        inv_date = payload.invoice_date or date.today()
        total_amt = round(payload.total_amount, 2)
        received_amt = round(
            payload.received_amount if payload.received_amount is not None else total_amt, 2
        )
        if received_amt > total_amt:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="received_amount cannot exceed total_amount.",
            )
        balance_due = round(total_amt - received_amt, 2)
        cust_name = (payload.customer_name or "").strip() or "Walk-in Customer"
        cust_phone = payload.customer_phone.strip() if payload.customer_phone else None
        cust_obj = (
            get_or_create_customer(db, customer_name=cust_name, customer_phone=cust_phone)
            if cust_name != "Walk-in Customer"
            else None
        )
        inv = Invoice(
            invoice_number=_next_invoice_number(db, inv_date),
            transaction_id=None,
            batch_id=None,
            business_name=business_name,
            customer_id=cust_obj.id if cust_obj else None,
            customer_name=cust_name,
            customer_phone=cust_phone,
            description=(payload.description or "").strip() or "Goods / Services",
            invoice_date=inv_date,
            total_amount=total_amt,
            received_amount=received_amt,
            balance_due=balance_due,
            raw_transcript=None,
            is_demo=False,
        )

    db.add(inv)
    db.commit()
    db.refresh(inv)
    return inv
