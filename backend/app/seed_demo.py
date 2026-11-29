"""Clearly labelled illustrative demo data loader and cleaner.

Demo records are always tagged with `is_demo = True` and `[DEMO]` descriptions
so evaluators can explore realistic Tamil/English/Tanglish shopkeeper workflows
without ever mixing unlabelled demo figures with real business entries.
"""

from __future__ import annotations

from datetime import date, timedelta
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import Customer, Invoice, Transaction
from app.query_engine import get_or_create_customer


def load_demo_data(
    db: Session, reference_date: date | None = None, session_id: str = "local"
) -> dict[str, int]:
    """Insert clearly labelled sample records if not already loaded."""
    existing_demo = db.scalar(
        select(Transaction.id).where(
            Transaction.session_id == session_id,
            Transaction.is_demo.is_(True),
            Transaction.is_deleted.is_(False),
        )
    )
    if existing_demo is not None:
        return {"inserted_transactions": 0, "already_loaded": 1}

    today = reference_date or date.today()
    yesterday = today - timedelta(days=1)
    two_days_ago = today - timedelta(days=2)

    sample_customers = [
        ("Ravi", "98401 11220", "Regular kirana customer (Demo)"),
        ("ரவி (Ravi Tamil)", None, "Tamil Unicode sample customer (Demo)"),
        ("Meena", "98402 44331", "Monthly provisions customer (Demo)"),
        ("Karthik", None, "Tea stall neighbor (Demo)"),
    ]
    cust_map: dict[str, Customer] = {}
    for name, phone, notes in sample_customers:
        cust = get_or_create_customer(
            db, customer_name=name, is_demo=True, session_id=session_id
        )
        if cust:
            if not cust.phone and phone:
                cust.phone = phone
            if not cust.notes and notes:
                cust.notes = notes
            cust_map[name] = cust

    samples = [
        {
            "transaction_type": "sale",
            "amount": 2450.0,
            "description": "[DEMO] Morning counter sales",
            "customer": None,
            "date": today,
            "raw_transcript": "Today morning counter sales 2450 rupees.",
            "language": "en",
        },
        {
            "transaction_type": "expense",
            "amount": 500.0,
            "description": "[DEMO] Petrol expense for delivery",
            "customer": None,
            "date": today,
            "raw_transcript": "Innaiku 500 rupees petrol expense.",
            "language": "mixed",
        },
        {
            "transaction_type": "credit_given",
            "amount": 500.0,
            "description": "[DEMO] ரவி - மளிகை சாமான் கடன்",
            "customer": cust_map["Ravi"],
            "date": today,
            "raw_transcript": "Ravi 500 rupees credit groceries.",
            "language": "en",
        },
        {
            "transaction_type": "repayment",
            "amount": 200.0,
            "description": "[DEMO] Repayment from Ravi",
            "customer": cust_map["Ravi"],
            "date": today,
            "raw_transcript": "Ravi paid back 200 rupees.",
            "language": "en",
        },
        {
            "transaction_type": "credit_given",
            "amount": 750.0,
            "description": "[DEMO] மீனா கடன்",
            "customer": cust_map["Meena"],
            "date": yesterday,
            "raw_transcript": "மீனா 750 ரூபாய் கடன் வாங்கினார்.",
            "language": "ta",
        },
        {
            "transaction_type": "sale",
            "amount": 3200.0,
            "description": "[DEMO] நேற்று மொத்த விற்பனை",
            "customer": None,
            "date": yesterday,
            "raw_transcript": "நேற்று விற்பனை 3200 ரூபாய்.",
            "language": "ta",
        },
        {
            "transaction_type": "expense",
            "amount": 850.0,
            "description": "[DEMO] Electricity bill payment",
            "customer": None,
            "date": yesterday,
            "raw_transcript": "Yesterday electricity bill 850 rupees.",
            "language": "en",
        },
        {
            "transaction_type": "credit_given",
            "amount": 400.0,
            "description": "[DEMO] Credit given to Karthik",
            "customer": cust_map["Karthik"],
            "date": two_days_ago,
            "raw_transcript": "Karthik 400 rupees kadan.",
            "language": "mixed",
        },
        {
            "transaction_type": "repayment",
            "amount": 400.0,
            "description": "[DEMO] Karthik settled credit",
            "customer": cust_map["Karthik"],
            "date": yesterday,
            "raw_transcript": "Karthik paid back 400 rupees.",
            "language": "en",
        },
        {
            "transaction_type": "sale",
            "amount": 1850.0,
            "description": "[DEMO] Evening counter sales",
            "customer": None,
            "date": two_days_ago,
            "raw_transcript": "Evening sales 1850 rupees.",
            "language": "en",
        },
    ]

    for idx, item in enumerate(samples):
        cust = item["customer"]
        tx = Transaction(
            session_id=session_id,
            transaction_type=item["transaction_type"],
            amount=item["amount"],
            description=item["description"],
            customer_id=cust.id if cust else None,
            customer_name_snapshot=cust.name if cust else None,
            transaction_date=item["date"],
            raw_transcript=item["raw_transcript"],
            input_source="demo",
            language=item["language"],
            client_request_id=f"demo-seed-{session_id[:12]}-{today.isoformat()}-{idx}",
            is_demo=True,
        )
        db.add(tx)

    db.commit()
    return {"inserted_transactions": len(samples), "already_loaded": 0}


def clear_demo_data(db: Session, session_id: str = "local") -> dict[str, int]:
    """Remove clearly labelled demo records while preserving all real user entries."""
    db.execute(
        delete(Invoice).where(Invoice.session_id == session_id, Invoice.is_demo.is_(True))
    )
    tx_res = db.execute(
        delete(Transaction).where(
            Transaction.session_id == session_id, Transaction.is_demo.is_(True)
        )
    )
    # Only delete demo customers that have no real transactions linked
    demo_custs = db.scalars(
        select(Customer).where(Customer.session_id == session_id, Customer.is_demo.is_(True))
    ).all()
    deleted_custs = 0
    for cust in demo_custs:
        real_tx = db.scalar(
            select(Transaction.id).where(
                Transaction.session_id == session_id,
                Transaction.customer_id == cust.id,
                Transaction.is_demo.is_(False),
                Transaction.is_deleted.is_(False),
            )
        )
        if real_tx is None:
            db.delete(cust)
            deleted_custs += 1
    db.commit()
    return {
        "deleted_transactions": tx_res.rowcount or 0,
        "deleted_customers": deleted_custs,
    }
