"""Customer credit ledger, contact management, and confirmed alias endpoints scoped per session."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import Customer, CustomerAlias
from app.parser import normalize_name
from app.query_engine import compute_customer_summaries, get_customer_detail
from app.schemas import (
    CustomerAliasCreate,
    CustomerAliasOut,
    CustomerCreate,
    CustomerDetail,
    CustomerSummary,
    CustomerUpdate,
)
from app.session import enforce_session_quota, get_session_id

router = APIRouter(prefix="/api/customers", tags=["customers"])


def _get_session_customer(db: Session, customer_id: int, session_id: str) -> Customer:
    cust = db.scalar(
        select(Customer).where(Customer.id == customer_id, Customer.session_id == session_id)
    )
    if not cust:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found.")
    return cust


@router.get("", response_model=list[CustomerSummary])
def list_customers(
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """List all session customers with computed credit, repayment, and outstanding balance."""
    return compute_customer_summaries(db, search=search, session_id=session_id)


@router.post("", response_model=CustomerSummary, status_code=status.HTTP_201_CREATED)
def create_customer(
    payload: CustomerCreate,
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Add a new customer to the session ledger."""
    enforce_session_quota(
        db,
        Customer,
        session_id,
        settings.DEMO_MAX_CUSTOMERS_PER_SESSION,
        "customers",
    )
    clean_name = " ".join(payload.name.strip().split())
    norm = normalize_name(clean_name)
    existing = db.scalar(
        select(Customer).where(
            Customer.session_id == session_id, Customer.normalized_name == norm
        )
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Customer '{existing.name}' already exists.",
        )

    cust = Customer(
        session_id=session_id,
        name=clean_name,
        normalized_name=norm,
        phone=payload.phone.strip() if payload.phone else None,
        notes=payload.notes.strip() if payload.notes else None,
        is_demo=False,
    )
    db.add(cust)
    db.commit()
    db.refresh(cust)

    return CustomerSummary(
        id=cust.id,
        name=cust.name,
        phone=cust.phone,
        notes=cust.notes,
        aliases=[],
        is_demo=cust.is_demo,
        total_credit_given=0.0,
        total_repaid=0.0,
        outstanding_balance=0.0,
        transaction_count=0,
        last_transaction_date=None,
    )


@router.get("/{customer_id}", response_model=CustomerDetail)
def get_customer(
    customer_id: int,
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Retrieve a single customer's credit summary and chronological transaction history."""
    detail = get_customer_detail(db, customer_id, session_id=session_id)
    if not detail:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found.")
    return detail


@router.put("/{customer_id}", response_model=CustomerSummary)
def update_customer(
    customer_id: int,
    payload: CustomerUpdate,
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Update customer name, phone number, or notes."""
    cust = _get_session_customer(db, customer_id, session_id)

    if payload.name is not None:
        clean_name = " ".join(payload.name.strip().split())
        norm = normalize_name(clean_name)
        clash = db.scalar(
            select(Customer).where(
                Customer.session_id == session_id,
                Customer.normalized_name == norm,
                Customer.id != customer_id,
            )
        )
        if clash:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Another customer named '{clash.name}' already exists.",
            )
        cust.name = clean_name
        cust.normalized_name = norm

    if payload.phone is not None:
        cust.phone = payload.phone.strip() or None
    if payload.notes is not None:
        cust.notes = payload.notes.strip() or None

    db.commit()
    detail = get_customer_detail(db, customer_id, session_id=session_id)
    assert detail is not None
    return CustomerSummary(
        id=detail.id,
        name=detail.name,
        phone=detail.phone,
        notes=detail.notes,
        aliases=detail.aliases,
        is_demo=detail.is_demo,
        total_credit_given=detail.total_credit_given,
        total_repaid=detail.total_repaid,
        outstanding_balance=detail.outstanding_balance,
        transaction_count=detail.transaction_count,
        last_transaction_date=detail.last_transaction_date,
    )


@router.get("/{customer_id}/aliases", response_model=list[CustomerAliasOut])
def list_customer_aliases(
    customer_id: int,
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """List confirmed aliases for a customer."""
    _get_session_customer(db, customer_id, session_id)
    return list(
        db.scalars(
            select(CustomerAlias).where(
                CustomerAlias.session_id == session_id,
                CustomerAlias.customer_id == customer_id,
            )
        ).all()
    )


@router.post(
    "/{customer_id}/aliases",
    response_model=CustomerAliasOut,
    status_code=status.HTTP_201_CREATED,
)
def add_customer_alias(
    customer_id: int,
    payload: CustomerAliasCreate,
    db: Session = Depends(get_db),
    session_id: str = Depends(get_session_id),
):
    """Save a user-confirmed alternative name or Tamil/English alias for a customer."""
    cust = _get_session_customer(db, customer_id, session_id)

    norm_alias = normalize_name(payload.alias)
    if norm_alias == cust.normalized_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Alias matches the customer's primary name.",
        )

    existing = db.scalar(
        select(CustomerAlias).where(
            CustomerAlias.session_id == session_id,
            CustomerAlias.normalized_alias == norm_alias,
        )
    )
    if existing:
        if existing.customer_id == customer_id:
            return existing
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Alias '{payload.alias}' is already assigned to '{existing.customer.name}'.",
        )

    row = CustomerAlias(
        session_id=session_id,
        customer_id=customer_id,
        alias=payload.alias,
        normalized_alias=norm_alias,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row
