"""SQLAlchemy ORM models for VoiceLedger."""

from datetime import date, datetime, timezone
from enum import Enum
from typing import Optional

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Index, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utc_now() -> datetime:
    """Return timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


class TransactionType(str, Enum):
    """Supported financial transaction categories.

    Note: credit_given is a customer receivable (not cash income),
    while repayment is cash received that reduces outstanding credit.
    """

    SALE = "sale"
    EXPENSE = "expense"
    CREDIT_GIVEN = "credit_given"
    REPAYMENT = "repayment"


class InputSource(str, Enum):
    """Origin of the transcript/entry for transparency."""

    WISPR_FLOW = "wispr_flow"
    BROWSER_MIC = "browser_mic"
    MANUAL = "manual"
    DEMO = "demo"


class Customer(Base):
    """Customer record for tracking credit given, repayments, and contact info."""

    __tablename__ = "customers"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(120), nullable=False, unique=True, index=True)
    phone: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )

    transactions: Mapped[list["Transaction"]] = relationship(
        "Transaction", back_populates="customer", passive_deletes=True
    )
    invoices: Mapped[list["Invoice"]] = relationship(
        "Invoice", back_populates="customer", passive_deletes=True
    )


class Transaction(Base):
    """Confirmed business or credit transaction."""

    __tablename__ = "transactions"
    __table_args__ = (
        Index("ix_transactions_date_type", "transaction_date", "transaction_type"),
        Index("ix_transactions_deleted_date", "is_deleted", "transaction_date"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    transaction_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    customer_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("customers.id", ondelete="SET NULL"), nullable=True, index=True
    )
    customer_name_snapshot: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    transaction_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    raw_transcript: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    input_source: Mapped[str] = mapped_column(String(32), default=InputSource.MANUAL.value, nullable=False)
    language: Mapped[str] = mapped_column(String(16), default="en", nullable=False)
    client_request_id: Mapped[Optional[str]] = mapped_column(String(80), unique=True, nullable=True)
    batch_id: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    sale_total_amount: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    sale_received_amount: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    sale_balance_due: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )

    customer: Mapped[Optional[Customer]] = relationship("Customer", back_populates="transactions")


class Invoice(Base):
    """Persistent customer invoice generated from a saved transaction without duplicating ledger entries."""

    __tablename__ = "invoices"
    __table_args__ = (
        Index("ix_invoices_date", "invoice_date"),
        Index("ix_invoices_source_tx", "transaction_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    invoice_number: Mapped[str] = mapped_column(String(40), nullable=False, unique=True, index=True)
    transaction_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True
    )
    batch_id: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    business_name: Mapped[str] = mapped_column(String(140), nullable=False)
    customer_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("customers.id", ondelete="SET NULL"), nullable=True, index=True
    )
    customer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    customer_phone: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    invoice_date: Mapped[date] = mapped_column(Date, nullable=False)
    total_amount: Mapped[float] = mapped_column(Float, nullable=False)
    received_amount: Mapped[float] = mapped_column(Float, nullable=False)
    balance_due: Mapped[float] = mapped_column(Float, nullable=False)
    raw_transcript: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    customer: Mapped[Optional[Customer]] = relationship("Customer", back_populates="invoices")


class AppSetting(Base):
    """Lightweight shop profile & UI preference settings."""

    __tablename__ = "app_settings"

    id: Mapped[int] = mapped_column(primary_key=True, default=1)
    business_name: Mapped[str] = mapped_column(String(140), default="Sri Lakshmi Kirana Store", nullable=False)
    owner_name: Mapped[str] = mapped_column(String(120), default="Shopkeeper", nullable=False)
    preferred_language: Mapped[str] = mapped_column(String(16), default="bilingual", nullable=False)
    currency_symbol: Mapped[str] = mapped_column(String(8), default="₹", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )
