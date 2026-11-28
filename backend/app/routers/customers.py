"""Customer credit ledger endpoints."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Customer
from app.parser import normalize_name
from app.query_engine import compute_customer_summaries, get_customer_detail
from app.schemas import CustomerCreate, CustomerDetail, CustomerSummary

router = APIRouter(prefix="/api/customers", tags=["customers"])


@router.get("", response_model=list[CustomerSummary])
def list_customers(
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """List all customers with computed credit, repayment, and outstanding balance."""
    return compute_customer_summaries(db, search=search)


@router.post("", response_model=CustomerSummary, status_code=status.HTTP_201_CREATED)
def create_customer(payload: CustomerCreate, db: Session = Depends(get_db)):
    """Add a new customer to the ledger."""
    clean_name = " ".join(payload.name.strip().split())
    norm = normalize_name(clean_name)
    existing = db.scalar(select(Customer).where(Customer.normalized_name == norm))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Customer '{existing.name}' already exists.",
        )

    cust = Customer(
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
        is_demo=cust.is_demo,
        total_credit_given=0.0,
        total_repaid=0.0,
        outstanding_balance=0.0,
        transaction_count=0,
        last_transaction_date=None,
    )


@router.get("/{customer_id}", response_model=CustomerDetail)
def get_customer(customer_id: int, db: Session = Depends(get_db)):
    """Retrieve a single customer's credit summary and chronological transaction history."""
    detail = get_customer_detail(db, customer_id)
    if not detail:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found.")
    return detail
