"""Pydantic v2 request and response schemas with strict validation."""

from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

TransactionTypeLiteral = Literal["sale", "expense", "credit_given", "repayment"]
DraftTypeLiteral = Literal["sale", "expense", "credit_given", "repayment", "partial_sale"]
InputSourceLiteral = Literal["wispr_flow", "browser_mic", "manual", "demo"]
LanguageLiteral = Literal["en", "ta", "bilingual", "auto"]


class TransactionBase(BaseModel):
    transaction_type: TransactionTypeLiteral
    amount: float = Field(..., gt=0, le=100_000_000, description="Positive transaction amount in INR")
    description: str = Field(..., min_length=1, max_length=255)
    customer_name: Optional[str] = Field(default=None, max_length=120)
    customer_id: Optional[int] = Field(default=None, ge=1)
    customer_phone: Optional[str] = Field(default=None, max_length=32)
    transaction_date: date

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Description cannot be empty.")
        return cleaned

    @field_validator("customer_name")
    @classmethod
    def clean_customer_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("customer_phone")
    @classmethod
    def clean_customer_phone(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_customer_for_credit_types(self):
        if self.transaction_type in ("credit_given", "repayment"):
            if not self.customer_name and not self.customer_id:
                raise ValueError(
                    "Customer name is required for customer credit or repayment transactions."
                )
        return self


class TransactionCreate(TransactionBase):
    raw_transcript: Optional[str] = Field(default=None, max_length=2000)
    input_source: InputSourceLiteral = "manual"
    language: str = Field(default="en", max_length=16)
    client_request_id: Optional[str] = Field(default=None, max_length=80)
    is_demo: bool = False


class PartialSaleCreate(BaseModel):
    """Atomic partial-payment sale: cash received + remaining customer credit without double counting."""

    total_amount: float = Field(..., gt=0, le=100_000_000)
    received_amount: float = Field(..., ge=0, le=100_000_000)
    description: str = Field(..., min_length=1, max_length=255)
    customer_name: Optional[str] = Field(default=None, max_length=120)
    customer_id: Optional[int] = Field(default=None, ge=1)
    customer_phone: Optional[str] = Field(default=None, max_length=32)
    transaction_date: date
    raw_transcript: Optional[str] = Field(default=None, max_length=2000)
    input_source: InputSourceLiteral = "manual"
    language: str = Field(default="en", max_length=16)
    client_request_id: Optional[str] = Field(default=None, max_length=80)
    is_demo: bool = False

    @field_validator("description")
    @classmethod
    def clean_desc(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Description cannot be empty.")
        return cleaned

    @field_validator("customer_name")
    @classmethod
    def clean_cname(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_partial_amounts(self):
        if self.received_amount > self.total_amount:
            raise ValueError("Received amount cannot exceed total sale amount.")
        balance = round(self.total_amount - self.received_amount, 2)
        if balance > 0 and not self.customer_name and not self.customer_id:
            raise ValueError(
                "Customer name is required when there is an unpaid credit balance."
            )
        return self


class PartialSaleUpdate(BaseModel):
    """Atomic update for an entire linked partial-payment sale batch."""

    total_amount: float = Field(..., gt=0, le=100_000_000)
    received_amount: float = Field(..., ge=0, le=100_000_000)
    description: str = Field(..., min_length=1, max_length=255)
    customer_name: Optional[str] = Field(default=None, max_length=120)
    customer_id: Optional[int] = Field(default=None, ge=1)
    customer_phone: Optional[str] = Field(default=None, max_length=32)
    transaction_date: date

    @model_validator(mode="after")
    def validate_amounts(self):
        if self.received_amount > self.total_amount:
            raise ValueError("Received amount cannot exceed total sale amount.")
        balance = round(self.total_amount - self.received_amount, 2)
        if balance > 0 and not (self.customer_name and self.customer_name.strip()) and not self.customer_id:
            raise ValueError("Customer name is required when balance due is greater than 0.")
        return self


class TransactionUpdate(BaseModel):
    transaction_type: Optional[TransactionTypeLiteral] = None
    amount: Optional[float] = Field(default=None, gt=0, le=100_000_000)
    description: Optional[str] = Field(default=None, min_length=1, max_length=255)
    customer_name: Optional[str] = Field(default=None, max_length=120)
    customer_id: Optional[int] = Field(default=None, ge=1)
    customer_phone: Optional[str] = Field(default=None, max_length=32)
    clear_customer: bool = False
    transaction_date: Optional[date] = None

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Description cannot be empty.")
        return cleaned

    @field_validator("customer_name")
    @classmethod
    def clean_customer_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    transaction_type: TransactionTypeLiteral
    amount: float
    description: str
    customer_id: Optional[int]
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    transaction_date: date
    raw_transcript: Optional[str]
    input_source: str
    language: str
    batch_id: Optional[str] = None
    sale_total_amount: Optional[float] = None
    sale_received_amount: Optional[float] = None
    sale_balance_due: Optional[float] = None
    is_demo: bool
    is_deleted: bool
    created_at: datetime
    updated_at: datetime


class PartialSaleOut(BaseModel):
    batch_id: str
    total_amount: float
    received_amount: float
    balance_due: float
    primary_transaction: TransactionOut
    created_transactions: list[TransactionOut]


class CustomerAliasOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    customer_id: int
    alias: str
    created_at: datetime


class CustomerAliasCreate(BaseModel):
    alias: str = Field(..., min_length=1, max_length=120)

    @field_validator("alias")
    @classmethod
    def clean_alias(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if not cleaned:
            raise ValueError("Alias cannot be empty.")
        return cleaned


class VocabularyCorrectionCreate(BaseModel):
    spoken_phrase: str = Field(..., min_length=1, max_length=120)
    corrected_phrase: str = Field(..., min_length=1, max_length=120)
    category: Literal["customer", "product", "business_term"] = "business_term"


class VocabularyCorrectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    spoken_phrase: str
    corrected_phrase: str
    category: str
    use_count: int


class CustomerCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=32)
    notes: Optional[str] = Field(default=None, max_length=500)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Customer name cannot be empty.")
        return cleaned


class CustomerUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=32)
    notes: Optional[str] = Field(default=None, max_length=500)


class CustomerSummary(BaseModel):
    id: int
    name: str
    phone: Optional[str] = None
    notes: Optional[str] = None
    aliases: list[str] = []
    is_demo: bool
    total_credit_given: float
    total_repaid: float
    outstanding_balance: float
    transaction_count: int
    last_transaction_date: Optional[date] = None


class CustomerDetail(CustomerSummary):
    transactions: list[TransactionOut]


class CustomerSuggestion(BaseModel):
    id: int
    name: str
    phone: Optional[str] = None
    similarity: float
    match_reason: str = "fuzzy"


class CorrectionSuggestion(BaseModel):
    original_text: str
    suggested_text: str
    category: Literal["customer", "product", "business_term"]
    reason: str
    customer_id: Optional[int] = None
    customer_phone: Optional[str] = None


class InvoiceCreate(BaseModel):
    transaction_id: Optional[int] = Field(default=None, ge=1)
    customer_name: Optional[str] = Field(default=None, max_length=120)
    customer_phone: Optional[str] = Field(default=None, max_length=32)
    description: Optional[str] = Field(default=None, max_length=255)
    invoice_date: Optional[date] = None
    total_amount: Optional[float] = Field(default=None, gt=0, le=100_000_000)
    received_amount: Optional[float] = Field(default=None, ge=0, le=100_000_000)


class InvoiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    invoice_number: str
    transaction_id: Optional[int] = None
    batch_id: Optional[str] = None
    business_name: str
    customer_id: Optional[int] = None
    customer_name: str
    customer_phone: Optional[str] = None
    description: str
    invoice_date: date
    total_amount: float
    received_amount: float
    balance_due: float
    raw_transcript: Optional[str] = None
    status: str = "active"
    sync_note: Optional[str] = None
    is_demo: bool
    created_at: datetime
    updated_at: Optional[datetime] = None


class InvoiceSummary(BaseModel):
    active_count: int
    voided_count: int
    archived_count: int
    active_total_amount: float
    active_received_amount: float
    active_balance_due: float


class VoiceParseRequest(BaseModel):
    transcript: str = Field(..., min_length=1, max_length=2000)
    alternatives: list[str] = Field(default_factory=list, max_length=5)
    recognition_confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    language: str = Field(default="auto", max_length=16)
    input_source: InputSourceLiteral = "wispr_flow"
    reference_date: Optional[date] = None


class ParsedTransactionDraft(BaseModel):
    transaction_type: Optional[DraftTypeLiteral] = None
    amount: Optional[float] = None
    total_amount: Optional[float] = None
    received_amount: Optional[float] = None
    balance_due: Optional[float] = None
    description: str
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    matched_customer_id: Optional[int] = None
    matched_alias: Optional[str] = None
    suggested_customers: list[CustomerSuggestion] = []
    possible_corrections: list[CorrectionSuggestion] = []
    suggest_invoice: bool = False
    transaction_date: date
    confidence: Literal["high", "medium", "low"]
    missing_fields: list[str]
    uncertain_fields: list[str]
    warnings: list[str]
    matched_clues: dict[str, list[str]]


class VoiceAnswer(BaseModel):
    query_type: str
    date_scope: str
    customer_name: Optional[str] = None
    matched_customer_id: Optional[int] = None
    answer_en: str
    answer_ta: str
    metrics: dict[str, float | int | str | None]
    records_count: int


class VoiceParseResponse(BaseModel):
    intent: Literal["transaction", "query", "uncertain"]
    transcript: str
    corrected_transcript: str
    detected_language: Literal["en", "ta", "mixed"]
    input_source: str
    draft: Optional[ParsedTransactionDraft] = None
    answer: Optional[VoiceAnswer] = None
    message: str


class VoiceQueryRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    language: str = Field(default="auto", max_length=16)
    reference_date: Optional[date] = None


class DashboardSummary(BaseModel):
    as_of_date: date
    today_sales: float
    today_expenses: float
    today_repayments: float
    today_credit_given: float
    today_net_cash_movement: float
    total_outstanding_credit: float
    total_sales_all_time: float
    total_expenses_all_time: float
    total_repayments_all_time: float
    net_cash_movement_all_time: float
    total_transactions_count: int
    demo_transactions_count: int
    recent_transactions: list[TransactionOut]
    top_credit_customers: list[CustomerSummary]


class DailyBreakdownPoint(BaseModel):
    date: date
    sales: float
    expenses: float
    credit_given: float
    repayments: float
    net_cash_movement: float


class ReportsResponse(BaseModel):
    start_date: date
    end_date: date
    total_sales: float
    total_expenses: float
    total_credit_given: float
    total_repayments: float
    net_recorded_cash_movement: float
    current_outstanding_credit: float
    transaction_count: int
    daily_breakdown: list[DailyBreakdownPoint]
    customer_balances: list[CustomerSummary]


class AppSettingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    business_name: str
    owner_name: str
    preferred_language: str
    currency_symbol: str


class AppSettingUpdate(BaseModel):
    business_name: Optional[str] = Field(default=None, min_length=1, max_length=140)
    owner_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    preferred_language: Optional[Literal["en", "ta", "bilingual"]] = None
