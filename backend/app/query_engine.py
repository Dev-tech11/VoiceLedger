"""Database-derived ledger calculations, customer balances, invoice sync, and voice query answers."""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Optional

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models import Customer, CustomerAlias, Invoice, Transaction, TransactionType
from app.parser import classify_query, normalize_name
from app.schemas import (
    CustomerDetail,
    CustomerSummary,
    DailyBreakdownPoint,
    DashboardSummary,
    ReportsResponse,
    TransactionOut,
    VoiceAnswer,
)


def _tx_to_out(tx: Transaction) -> TransactionOut:
    return TransactionOut(
        id=tx.id,
        transaction_type=tx.transaction_type,  # type: ignore[arg-type]
        amount=round(tx.amount, 2),
        description=tx.description,
        customer_id=tx.customer_id,
        customer_name=tx.customer.name if tx.customer else tx.customer_name_snapshot,
        customer_phone=tx.customer.phone if tx.customer else None,
        transaction_date=tx.transaction_date,
        raw_transcript=tx.raw_transcript,
        input_source=tx.input_source,
        language=tx.language,
        batch_id=tx.batch_id,
        sale_total_amount=tx.sale_total_amount,
        sale_received_amount=tx.sale_received_amount,
        sale_balance_due=tx.sale_balance_due,
        is_demo=tx.is_demo,
        is_deleted=tx.is_deleted,
        created_at=tx.created_at,
        updated_at=tx.updated_at,
    )


def get_or_create_customer(
    db: Session,
    customer_name: Optional[str] = None,
    customer_id: Optional[int] = None,
    customer_phone: Optional[str] = None,
    is_demo: bool = False,
    session_id: str = "local",
) -> Optional[Customer]:
    """Resolve an existing customer by ID, exact normalized name, or confirmed alias; never fuzzy-merge."""
    clean_phone = customer_phone.strip() if customer_phone and customer_phone.strip() else None

    if customer_id is not None:
        existing_by_id = db.scalar(
            select(Customer).where(
                Customer.id == customer_id, Customer.session_id == session_id
            )
        )
        if existing_by_id:
            if clean_phone and not existing_by_id.phone:
                existing_by_id.phone = clean_phone
            return existing_by_id

    if not customer_name or not customer_name.strip():
        return None

    clean_name = " ".join(customer_name.strip().split())
    norm = normalize_name(clean_name)
    existing = db.scalar(
        select(Customer).where(
            Customer.normalized_name == norm, Customer.session_id == session_id
        )
    )
    if existing:
        if clean_phone and not existing.phone:
            existing.phone = clean_phone
        return existing

    # Check confirmed customer aliases
    alias_row = db.scalar(
        select(CustomerAlias).where(
            CustomerAlias.normalized_alias == norm,
            CustomerAlias.session_id == session_id,
        )
    )
    if alias_row and alias_row.customer:
        if clean_phone and not alias_row.customer.phone:
            alias_row.customer.phone = clean_phone
        return alias_row.customer

    created = Customer(
        session_id=session_id,
        name=clean_name,
        normalized_name=norm,
        phone=clean_phone,
        is_demo=is_demo,
    )
    db.add(created)
    db.flush()
    return created


def get_customer_outstanding_balance(
    db: Session,
    customer_id: int,
    exclude_transaction_id: Optional[int] = None,
    session_id: str = "local",
) -> float:
    """Compute customer's exact current outstanding credit balance from active transactions."""
    stmt = select(Transaction).where(
        Transaction.session_id == session_id,
        Transaction.customer_id == customer_id,
        Transaction.is_deleted.is_(False),
    )
    if exclude_transaction_id is not None:
        stmt = stmt.where(Transaction.id != exclude_transaction_id)
    txs = db.scalars(stmt).all()
    credit_given = sum(
        tx.amount for tx in txs if tx.transaction_type == TransactionType.CREDIT_GIVEN.value
    )
    repaid = sum(
        tx.amount for tx in txs if tx.transaction_type == TransactionType.REPAYMENT.value
    )
    return round(credit_given - repaid, 2)


def sync_invoices_for_transaction_or_batch(
    db: Session,
    tx: Transaction,
) -> None:
    """Keep linked invoices synchronized when transactions or partial-sale batches are edited/deleted."""
    conditions = [Invoice.transaction_id == tx.id]
    if tx.batch_id:
        conditions.append(Invoice.batch_id == tx.batch_id)

    linked_invoices = db.scalars(
        select(Invoice).where(Invoice.session_id == tx.session_id, or_(*conditions))
    ).all()
    if not linked_invoices:
        return

    if tx.batch_id:
        batch_rows = db.scalars(
            select(Transaction).where(
                Transaction.session_id == tx.session_id,
                Transaction.batch_id == tx.batch_id,
                Transaction.is_deleted.is_(False),
            )
        ).all()
        if not batch_rows:
            for inv in linked_invoices:
                if inv.status != "archived":
                    inv.status = "voided"
                inv.sync_note = "Voided: linked partial-payment transactions were deleted (original amounts preserved)."
            return

        cash_amt = round(
            sum(r.amount for r in batch_rows if r.transaction_type == TransactionType.SALE.value),
            2,
        )
        credit_amt = round(
            sum(r.amount for r in batch_rows if r.transaction_type == TransactionType.CREDIT_GIVEN.value),
            2,
        )
        total_amt = round(cash_amt + credit_amt, 2)
        rep = batch_rows[0]
        cust_name = (rep.customer.name if rep.customer else rep.customer_name_snapshot) or "Walk-in Customer"
        cust_phone = rep.customer.phone if rep.customer else None

        for inv in linked_invoices:
            inv.status = "active"
            inv.customer_id = rep.customer_id
            inv.customer_name = cust_name
            inv.customer_phone = cust_phone
            inv.invoice_date = rep.transaction_date
            inv.total_amount = total_amt
            inv.received_amount = cash_amt
            inv.balance_due = credit_amt
            inv.sync_note = "Synced with updated partial-payment ledger entries."
        return

    # Single standalone transaction
    if tx.is_deleted:
        for inv in linked_invoices:
            if inv.status != "archived":
                inv.status = "voided"
            inv.sync_note = f"Voided: linked transaction #{tx.id} was deleted (original amounts preserved)."
        return

    if tx.transaction_type == TransactionType.EXPENSE.value:
        for inv in linked_invoices:
            inv.status = "voided"
            inv.sync_note = f"Voided: transaction #{tx.id} was corrected to an expense."
        return

    total_amt = round(tx.sale_total_amount if tx.sale_total_amount is not None else tx.amount, 2)
    if tx.sale_received_amount is not None:
        received_amt = round(tx.sale_received_amount, 2)
    elif tx.transaction_type in (TransactionType.SALE.value, TransactionType.REPAYMENT.value):
        received_amt = round(tx.amount, 2)
    else:
        received_amt = 0.0
    balance_due = round(max(0.0, total_amt - received_amt), 2)
    cust_name = (tx.customer.name if tx.customer else tx.customer_name_snapshot) or "Walk-in Customer"
    cust_phone = tx.customer.phone if tx.customer else None

    for inv in linked_invoices:
        inv.status = "active"
        inv.customer_id = tx.customer_id
        inv.customer_name = cust_name
        inv.customer_phone = cust_phone
        inv.description = tx.description
        inv.invoice_date = tx.transaction_date
        inv.total_amount = total_amt
        inv.received_amount = received_amt
        inv.balance_due = balance_due
        inv.sync_note = f"Synced with edited transaction #{tx.id}."


def compute_customer_summaries(
    db: Session, search: Optional[str] = None, session_id: str = "local"
) -> list[CustomerSummary]:
    """Compute credit given, repayments received, aliases, and outstanding balance per customer."""
    customers = db.scalars(
        select(Customer)
        .where(Customer.session_id == session_id)
        .order_by(Customer.name.asc())
    ).all()
    txs = db.scalars(
        select(Transaction).where(
            Transaction.session_id == session_id,
            Transaction.is_deleted.is_(False),
            Transaction.customer_id.is_not(None),
        )
    ).all()
    aliases = db.scalars(
        select(CustomerAlias).where(CustomerAlias.session_id == session_id)
    ).all()

    by_customer: dict[int, list[Transaction]] = defaultdict(list)
    for tx in txs:
        if tx.customer_id is not None:
            by_customer[tx.customer_id].append(tx)

    aliases_by_cust: dict[int, list[str]] = defaultdict(list)
    for al in aliases:
        aliases_by_cust[al.customer_id].append(al.alias)

    search_norm = normalize_name(search) if search else None
    summaries: list[CustomerSummary] = []

    for cust in customers:
        cust_aliases = aliases_by_cust.get(cust.id, [])
        if search_norm:
            phone_match = bool(cust.phone and search_norm in cust.phone.lower())
            alias_match = any(search_norm in a.lower() for a in cust_aliases)
            if search_norm not in cust.normalized_name and not phone_match and not alias_match:
                continue
        cust_txs = by_customer.get(cust.id, [])
        credit_given = sum(
            tx.amount for tx in cust_txs if tx.transaction_type == TransactionType.CREDIT_GIVEN.value
        )
        repaid = sum(
            tx.amount for tx in cust_txs if tx.transaction_type == TransactionType.REPAYMENT.value
        )
        outstanding = round(credit_given - repaid, 2)
        last_date = max((tx.transaction_date for tx in cust_txs), default=None)

        summaries.append(
            CustomerSummary(
                id=cust.id,
                name=cust.name,
                phone=cust.phone,
                notes=cust.notes,
                aliases=cust_aliases,
                is_demo=cust.is_demo,
                total_credit_given=round(credit_given, 2),
                total_repaid=round(repaid, 2),
                outstanding_balance=outstanding,
                transaction_count=len(cust_txs),
                last_transaction_date=last_date,
            )
        )

    summaries.sort(key=lambda c: (-c.outstanding_balance, c.name.lower()))
    return summaries


def get_customer_detail(
    db: Session, customer_id: int, session_id: str = "local"
) -> Optional[CustomerDetail]:
    """Return full customer summary and chronological transactions."""
    cust = db.scalar(
        select(Customer).where(Customer.id == customer_id, Customer.session_id == session_id)
    )
    if not cust:
        return None

    txs = db.scalars(
        select(Transaction)
        .where(
            Transaction.session_id == session_id,
            Transaction.customer_id == customer_id,
            Transaction.is_deleted.is_(False),
        )
        .order_by(Transaction.transaction_date.desc(), Transaction.id.desc())
    ).all()
    cust_aliases = [al.alias for al in cust.aliases]

    credit_given = sum(
        tx.amount for tx in txs if tx.transaction_type == TransactionType.CREDIT_GIVEN.value
    )
    repaid = sum(
        tx.amount for tx in txs if tx.transaction_type == TransactionType.REPAYMENT.value
    )
    last_date = max((tx.transaction_date for tx in txs), default=None)

    return CustomerDetail(
        id=cust.id,
        name=cust.name,
        phone=cust.phone,
        notes=cust.notes,
        aliases=cust_aliases,
        is_demo=cust.is_demo,
        total_credit_given=round(credit_given, 2),
        total_repaid=round(repaid, 2),
        outstanding_balance=round(credit_given - repaid, 2),
        transaction_count=len(txs),
        last_transaction_date=last_date,
        transactions=[_tx_to_out(tx) for tx in txs],
    )


def _sum_by_type(txs: list[Transaction]) -> dict[str, float]:
    totals = {
        TransactionType.SALE.value: 0.0,
        TransactionType.EXPENSE.value: 0.0,
        TransactionType.CREDIT_GIVEN.value: 0.0,
        TransactionType.REPAYMENT.value: 0.0,
    }
    for tx in txs:
        if tx.transaction_type in totals:
            totals[tx.transaction_type] += tx.amount
    return {k: round(v, 2) for k, v in totals.items()}


def build_dashboard_summary(
    db: Session, as_of: Optional[date] = None, session_id: str = "local"
) -> DashboardSummary:
    """Compute real-time dashboard figures strictly from saved ledger transactions."""
    today = as_of or date.today()
    active_txs = db.scalars(
        select(Transaction)
        .where(Transaction.session_id == session_id, Transaction.is_deleted.is_(False))
        .order_by(Transaction.transaction_date.desc(), Transaction.id.desc())
    ).all()

    today_txs = [tx for tx in active_txs if tx.transaction_date == today]
    today_totals = _sum_by_type(today_txs)
    all_totals = _sum_by_type(active_txs)

    today_net_cash = round(
        today_totals["sale"] + today_totals["repayment"] - today_totals["expense"], 2
    )
    all_net_cash = round(
        all_totals["sale"] + all_totals["repayment"] - all_totals["expense"], 2
    )

    customer_summaries = compute_customer_summaries(db, session_id=session_id)
    total_outstanding = round(sum(max(c.outstanding_balance, 0.0) for c in customer_summaries), 2)
    demo_count = sum(1 for tx in active_txs if tx.is_demo)

    return DashboardSummary(
        as_of_date=today,
        today_sales=today_totals["sale"],
        today_expenses=today_totals["expense"],
        today_repayments=today_totals["repayment"],
        today_credit_given=today_totals["credit_given"],
        today_net_cash_movement=today_net_cash,
        total_outstanding_credit=total_outstanding,
        total_sales_all_time=all_totals["sale"],
        total_expenses_all_time=all_totals["expense"],
        total_repayments_all_time=all_totals["repayment"],
        net_cash_movement_all_time=all_net_cash,
        total_transactions_count=len(active_txs),
        demo_transactions_count=demo_count,
        recent_transactions=[_tx_to_out(tx) for tx in active_txs[:6]],
        top_credit_customers=[c for c in customer_summaries if c.outstanding_balance > 0][:5],
    )


def build_reports(
    db: Session, start_date: date, end_date: date, session_id: str = "local"
) -> ReportsResponse:
    """Generate date-filtered cash movement and daily chart points from saved transactions."""
    txs = db.scalars(
        select(Transaction)
        .where(
            Transaction.session_id == session_id,
            Transaction.is_deleted.is_(False),
            Transaction.transaction_date >= start_date,
            Transaction.transaction_date <= end_date,
        )
        .order_by(Transaction.transaction_date.asc(), Transaction.id.asc())
    ).all()

    totals = _sum_by_type(txs)
    net_cash = round(totals["sale"] + totals["repayment"] - totals["expense"], 2)

    by_day: dict[date, list[Transaction]] = defaultdict(list)
    for tx in txs:
        by_day[tx.transaction_date].append(tx)

    daily_points: list[DailyBreakdownPoint] = []
    day_span = (end_date - start_date).days + 1
    if txs and day_span <= 31:
        dates_iter = [start_date + timedelta(days=offset) for offset in range(day_span)]
    else:
        dates_iter = sorted(by_day.keys())

    for d in dates_iter:
        day_totals = _sum_by_type(by_day.get(d, []))
        day_net = round(
            day_totals["sale"] + day_totals["repayment"] - day_totals["expense"], 2
        )
        daily_points.append(
            DailyBreakdownPoint(
                date=d,
                sales=day_totals["sale"],
                expenses=day_totals["expense"],
                credit_given=day_totals["credit_given"],
                repayments=day_totals["repayment"],
                net_cash_movement=day_net,
            )
        )

    customer_balances = compute_customer_summaries(db, session_id=session_id)
    current_outstanding = round(
        sum(max(c.outstanding_balance, 0.0) for c in customer_balances), 2
    )

    return ReportsResponse(
        start_date=start_date,
        end_date=end_date,
        total_sales=totals["sale"],
        total_expenses=totals["expense"],
        total_credit_given=totals["credit_given"],
        total_repayments=totals["repayment"],
        net_recorded_cash_movement=net_cash,
        current_outstanding_credit=current_outstanding,
        transaction_count=len(txs),
        daily_breakdown=daily_points,
        customer_balances=customer_balances,
    )


def _fmt_inr(amount: float) -> str:
    if amount.is_integer():
        return f"₹{int(amount):,}"
    return f"₹{amount:,.2f}"


def answer_business_query(
    db: Session,
    question: str,
    reference_date: Optional[date] = None,
    session_id: str = "local",
) -> VoiceAnswer:
    """Answer a natural-language business or customer balance question using real DB rows."""
    ref = reference_date or date.today()
    customers = db.execute(
        select(Customer.id, Customer.name, Customer.phone).where(
            Customer.session_id == session_id
        )
    ).all()
    q_type, date_scope, cid, cname = classify_query(question, customers)

    if date_scope == "yesterday":
        target_date = ref - timedelta(days=1)
        scope_label_en = "yesterday"
        scope_label_ta = "நேற்று"
    elif date_scope == "today":
        target_date = ref
        scope_label_en = "today"
        scope_label_ta = "இன்று"
    else:
        target_date = None
        scope_label_en = "overall"
        scope_label_ta = "மொத்தமாக"

    if q_type == "customer_balance" and cname:
        matched_customer: Optional[Customer] = None
        if cid is not None:
            matched_customer = db.scalar(
                select(Customer).where(Customer.id == cid, Customer.session_id == session_id)
            )
        if not matched_customer:
            norm = normalize_name(cname)
            matched_customer = db.scalar(
                select(Customer).where(
                    Customer.normalized_name == norm, Customer.session_id == session_id
                )
            )
        if not matched_customer:
            alias_row = db.scalar(
                select(CustomerAlias).where(
                    CustomerAlias.normalized_alias == normalize_name(cname),
                    CustomerAlias.session_id == session_id,
                )
            )
            if alias_row:
                matched_customer = alias_row.customer
        if not matched_customer:
            all_custs = db.scalars(
                select(Customer).where(Customer.session_id == session_id)
            ).all()
            for c in all_custs:
                if normalize_name(cname) in c.normalized_name or c.normalized_name in normalize_name(cname):
                    matched_customer = c
                    break

        if not matched_customer:
            return VoiceAnswer(
                query_type="customer_balance",
                date_scope="all",
                customer_name=cname,
                matched_customer_id=None,
                answer_en=f"No customer record was found for '{cname}' in your saved ledger.",
                answer_ta=f"உங்கள் கணக்குப் பதிவில் '{cname}' என்ற வாடிக்கையாளர் பதிவு இல்லை.",
                metrics={"outstanding_balance": 0.0, "total_credit_given": 0.0, "total_repaid": 0.0},
                records_count=0,
            )

        detail = get_customer_detail(db, matched_customer.id, session_id=session_id)
        assert detail is not None
        return VoiceAnswer(
            query_type="customer_balance",
            date_scope="all",
            customer_name=detail.name,
            matched_customer_id=detail.id,
            answer_en=(
                f"{detail.name} has taken {_fmt_inr(detail.total_credit_given)} in credit, "
                f"repaid {_fmt_inr(detail.total_repaid)}, and currently owes {_fmt_inr(detail.outstanding_balance)}."
            ),
            answer_ta=(
                f"{detail.name} மொத்தம் {_fmt_inr(detail.total_credit_given)} கடன் வாங்கியுள்ளார்; "
                f"{_fmt_inr(detail.total_repaid)} திருப்பி கொடுத்துள்ளார். "
                f"தற்போதைய கடன் பாக்கி {_fmt_inr(detail.outstanding_balance)}."
            ),
            metrics={
                "total_credit_given": detail.total_credit_given,
                "total_repaid": detail.total_repaid,
                "outstanding_balance": detail.outstanding_balance,
            },
            records_count=detail.transaction_count,
        )

    if q_type == "outstanding_total":
        summaries = compute_customer_summaries(db, session_id=session_id)
        total_out = round(sum(max(c.outstanding_balance, 0.0) for c in summaries), 2)
        pending_count = sum(1 for c in summaries if c.outstanding_balance > 0)
        return VoiceAnswer(
            query_type="outstanding_total",
            date_scope="all",
            answer_en=f"Total outstanding customer credit is {_fmt_inr(total_out)} across {pending_count} customer(s).",
            answer_ta=f"{pending_count} வாடிக்கையாளர்களிடம் மொத்த கடன் பாக்கி {_fmt_inr(total_out)} உள்ளது.",
            metrics={"outstanding_credit": total_out, "customers_with_balance": pending_count},
            records_count=sum(c.transaction_count for c in summaries),
        )

    stmt = select(Transaction).where(
        Transaction.session_id == session_id, Transaction.is_deleted.is_(False)
    )
    if target_date is not None:
        stmt = stmt.where(Transaction.transaction_date == target_date)
    txs = db.scalars(stmt).all()
    totals = _sum_by_type(txs)
    net_cash = round(totals["sale"] + totals["repayment"] - totals["expense"], 2)

    if q_type == "daily_sales":
        return VoiceAnswer(
            query_type="daily_sales",
            date_scope=date_scope,
            answer_en=(
                f"Recorded sales {scope_label_en} total {_fmt_inr(totals['sale'])} "
                f"(plus {_fmt_inr(totals['repayment'])} in customer repayments; credit given is tracked separately)."
            ),
            answer_ta=(
                f"{scope_label_ta} பதிவான விற்பனை {_fmt_inr(totals['sale'])} "
                f"(வாடிக்கையாளர் கடன் திருப்பி செலுத்தல் {_fmt_inr(totals['repayment'])}; கடன் வழங்கல் தனியாக கணக்கிடப்படுகிறது)."
            ),
            metrics={
                "sales": totals["sale"],
                "repayments": totals["repayment"],
                "expenses": totals["expense"],
                "net_cash_movement": net_cash,
            },
            records_count=len(txs),
        )

    if q_type == "daily_expenses":
        return VoiceAnswer(
            query_type="daily_expenses",
            date_scope=date_scope,
            answer_en=f"Recorded expenses {scope_label_en} total {_fmt_inr(totals['expense'])}.",
            answer_ta=f"{scope_label_ta} பதிவான மொத்த செலவு {_fmt_inr(totals['expense'])}.",
            metrics={"expenses": totals["expense"]},
            records_count=len([t for t in txs if t.transaction_type == TransactionType.EXPENSE.value]),
        )

    return VoiceAnswer(
        query_type="business_summary",
        date_scope=date_scope,
        answer_en=(
            f"Summary ({scope_label_en}): Sales {_fmt_inr(totals['sale'])}, "
            f"Expenses {_fmt_inr(totals['expense'])}, Repayments {_fmt_inr(totals['repayment'])}, "
            f"Credit Given {_fmt_inr(totals['credit_given'])}. "
            f"Net recorded cash movement is {_fmt_inr(net_cash)}."
        ),
        answer_ta=(
            f"{scope_label_ta} சுருக்கம்: விற்பனை {_fmt_inr(totals['sale'])}, "
            f"செலவு {_fmt_inr(totals['expense'])}, கடன் வசூல் {_fmt_inr(totals['repayment'])}, "
            f"கொடுத்த கடன் {_fmt_inr(totals['credit_given'])}. "
            f"நிகர ரொக்க நகர்வு {_fmt_inr(net_cash)}."
        ),
        metrics={
            "sales": totals["sale"],
            "expenses": totals["expense"],
            "repayments": totals["repayment"],
            "credit_given": totals["credit_given"],
            "net_cash_movement": net_cash,
        },
        records_count=len(txs),
    )
