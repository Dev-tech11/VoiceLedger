"""End-to-end API tests covering transactions, partial payments, invoices, credit ledger, and migrations."""

from datetime import date
import sqlite3

from sqlalchemy import create_engine, inspect

from app.database import ensure_schema_migrations


TODAY = date.today().isoformat()


def test_health_endpoint(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_parse_does_not_auto_save(client):
    parse_resp = client.post(
        "/api/voice/parse",
        json={"transcript": "Today sales 2000 rupees.", "input_source": "wispr_flow"},
    )
    assert parse_resp.status_code == 200
    data = parse_resp.json()
    assert data["intent"] == "transaction"
    assert data["draft"]["amount"] == 2000.0

    list_resp = client.get("/api/transactions")
    assert list_resp.status_code == 200
    assert list_resp.json() == []


def test_full_ledger_calculations_and_credit_separation(client):
    r1 = client.post(
        "/api/transactions",
        json={
            "transaction_type": "sale",
            "amount": 2000,
            "description": "Morning sales",
            "transaction_date": TODAY,
            "client_request_id": "req-sale-1",
            "input_source": "wispr_flow",
        },
    )
    assert r1.status_code == 201

    r2 = client.post(
        "/api/transactions",
        json={
            "transaction_type": "expense",
            "amount": 500,
            "description": "Petrol expense",
            "transaction_date": TODAY,
            "client_request_id": "req-exp-1",
            "input_source": "wispr_flow",
        },
    )
    assert r2.status_code == 201

    r3 = client.post(
        "/api/transactions",
        json={
            "transaction_type": "credit_given",
            "amount": 500,
            "description": "ரவி மளிகை கடன்",
            "customer_name": "ரவி",
            "customer_phone": "9876543210",
            "transaction_date": TODAY,
            "raw_transcript": "ரவி 500 ரூபாய் கடன் வாங்கினார்.",
            "language": "ta",
            "client_request_id": "req-cred-1",
            "input_source": "wispr_flow",
        },
    )
    assert r3.status_code == 201
    assert r3.json()["customer_name"] == "ரவி"
    assert r3.json()["customer_phone"] == "9876543210"

    r4 = client.post(
        "/api/transactions",
        json={
            "transaction_type": "repayment",
            "amount": 200,
            "description": "ரவி திருப்பி கொடுத்தார்",
            "customer_name": "ரவி",
            "transaction_date": TODAY,
            "client_request_id": "req-rep-1",
            "input_source": "wispr_flow",
        },
    )
    assert r4.status_code == 201

    dash = client.get("/api/reports/dashboard").json()
    assert dash["today_sales"] == 2000.0
    assert dash["today_expenses"] == 500.0
    assert dash["today_repayments"] == 200.0
    assert dash["today_credit_given"] == 500.0
    assert dash["today_net_cash_movement"] == 1700.0
    assert dash["total_outstanding_credit"] == 300.0

    customers = client.get("/api/customers").json()
    assert len(customers) == 1
    assert customers[0]["name"] == "ரவி"
    assert customers[0]["phone"] == "9876543210"
    assert customers[0]["total_credit_given"] == 500.0
    assert customers[0]["total_repaid"] == 200.0
    assert customers[0]["outstanding_balance"] == 300.0

    q_sales = client.post("/api/voice/parse", json={"transcript": "How much did I earn today?"})
    assert q_sales.status_code == 200
    assert q_sales.json()["intent"] == "query"
    assert q_sales.json()["answer"]["metrics"]["sales"] == 2000.0

    q_cust = client.post(
        "/api/voice/parse",
        json={"transcript": "ரவி எவ்வளவு கடன் வாங்கியிருக்கிறார்?"},
    )
    assert q_cust.status_code == 200
    ans = q_cust.json()["answer"]
    assert ans["customer_name"] == "ரவி"
    assert ans["metrics"]["outstanding_balance"] == 300.0


def test_partial_sale_atomic_recording_and_invoice_no_duplicates(client):
    res = client.post(
        "/api/transactions/partial-sale",
        json={
            "total_amount": 1000,
            "received_amount": 400,
            "description": "ரவி மளிகை சாமான்",
            "customer_name": "ரவி",
            "customer_phone": "9876501234",
            "transaction_date": TODAY,
            "raw_transcript": "ரவி 1000 ரூபாய் சாமான் வாங்கினார் 400 கொடுத்தார்",
            "input_source": "browser_mic",
            "language": "ta",
            "client_request_id": "partial-req-1",
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert body["total_amount"] == 1000.0
    assert body["received_amount"] == 400.0
    assert body["balance_due"] == 600.0
    assert len(body["created_transactions"]) == 2

    # Duplicate partial-sale blocked
    dup = client.post(
        "/api/transactions/partial-sale",
        json={
            "total_amount": 1000,
            "received_amount": 400,
            "description": "ரவி மளிகை சாமான்",
            "customer_name": "ரவி",
            "transaction_date": TODAY,
            "client_request_id": "partial-req-1",
        },
    )
    assert dup.status_code == 409

    # Verify zero double counting on dashboard
    dash = client.get("/api/reports/dashboard").json()
    assert dash["today_sales"] == 400.0
    assert dash["today_credit_given"] == 600.0
    assert dash["total_outstanding_credit"] == 600.0
    assert dash["today_net_cash_movement"] == 400.0

    # Generate invoice from primary transaction without duplicating transactions
    primary_tx_id = body["primary_transaction"]["id"]
    inv_resp = client.post("/api/invoices", json={"transaction_id": primary_tx_id})
    assert inv_resp.status_code == 201
    inv = inv_resp.json()
    assert inv["invoice_number"].startswith("INV-")
    assert inv["total_amount"] == 1000.0
    assert inv["received_amount"] == 400.0
    assert inv["balance_due"] == 600.0
    assert inv["customer_name"] == "ரவி"
    assert inv["customer_phone"] == "9876501234"

    # Calling invoice generation again for the second tx in same batch returns SAME invoice
    second_tx_id = body["created_transactions"][1]["id"]
    inv_resp_2 = client.post("/api/invoices", json={"transaction_id": second_tx_id})
    assert inv_resp_2.status_code == 201
    assert inv_resp_2.json()["invoice_number"] == inv["invoice_number"]

    # Confirm transaction count did not increase and invoice search works
    assert len(client.get("/api/transactions").json()) == 2
    assert len(client.get("/api/invoices?search=ரவி").json()) == 1


def test_transaction_correction_and_customer_phone_update(client):
    created = client.post(
        "/api/transactions",
        json={
            "transaction_type": "sale",
            "amount": 1000,
            "description": "Counter sale misrecognised",
            "transaction_date": TODAY,
            "client_request_id": "req-fix-1",
        },
    ).json()

    tx_id = created["id"]
    updated = client.put(
        f"/api/transactions/{tx_id}",
        json={
            "transaction_type": "expense",
            "amount": 350,
            "description": "Corrected petrol expense",
        },
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["transaction_type"] == "expense"
    assert body["amount"] == 350.0

    cust = client.post("/api/customers", json={"name": "Meena"}).json()
    cust_up = client.put(f"/api/customers/{cust['id']}", json={"phone": "9988776655"})
    assert cust_up.status_code == 200
    assert cust_up.json()["phone"] == "9988776655"


def test_duplicate_submission_protection(client):
    payload = {
        "transaction_type": "sale",
        "amount": 750,
        "description": "Evening counter",
        "transaction_date": TODAY,
        "client_request_id": "dup-key-123",
    }
    assert client.post("/api/transactions", json=payload).status_code == 201
    assert client.post("/api/transactions", json=payload).status_code == 409

    no_key_payload = {
        "transaction_type": "expense",
        "amount": 120,
        "description": "Tea",
        "transaction_date": TODAY,
    }
    assert client.post("/api/transactions", json=no_key_payload).status_code == 201
    assert client.post("/api/transactions", json=no_key_payload).status_code == 409


def test_validation_invalid_and_missing_values(client):
    r_neg = client.post(
        "/api/transactions",
        json={
            "transaction_type": "sale",
            "amount": -50,
            "description": "Invalid",
            "transaction_date": TODAY,
        },
    )
    assert r_neg.status_code == 422

    r_no_cust = client.post(
        "/api/transactions",
        json={
            "transaction_type": "credit_given",
            "amount": 250,
            "description": "Missing customer",
            "transaction_date": TODAY,
        },
    )
    assert r_no_cust.status_code == 422


def test_audit_safe_delete_and_demo_isolation(client):
    demo_res = client.post("/api/demo/load")
    assert demo_res.status_code == 200
    assert demo_res.json()["inserted_transactions"] > 0

    real_tx = client.post(
        "/api/transactions",
        json={
            "transaction_type": "sale",
            "amount": 900,
            "description": "Real cash sale",
            "transaction_date": TODAY,
            "client_request_id": "real-1",
        },
    ).json()

    assert client.delete(f"/api/transactions/{real_tx['id']}").status_code == 400
    assert client.post("/api/demo/clear").status_code == 200
    remaining = client.get("/api/transactions").json()
    assert len(remaining) == 1
    assert remaining[0]["id"] == real_tx["id"]

    assert client.delete(f"/api/transactions/{real_tx['id']}?confirm=true").status_code == 200
    assert client.get("/api/transactions").json() == []


def test_safe_schema_migration_preserves_legacy_rows(tmp_path):
    legacy_db = tmp_path / "legacy.db"
    conn = sqlite3.connect(legacy_db)
    conn.execute(
        """
        CREATE TABLE transactions (
            id INTEGER PRIMARY KEY,
            transaction_type VARCHAR(32) NOT NULL,
            amount FLOAT NOT NULL,
            description VARCHAR(255) NOT NULL,
            customer_id INTEGER,
            customer_name_snapshot VARCHAR(120),
            transaction_date DATE NOT NULL,
            raw_transcript TEXT,
            input_source VARCHAR(32) NOT NULL,
            language VARCHAR(16) NOT NULL,
            client_request_id VARCHAR(80),
            is_demo BOOLEAN NOT NULL,
            is_deleted BOOLEAN NOT NULL,
            deleted_at DATETIME,
            created_at DATETIME NOT NULL,
            updated_at DATETIME NOT NULL
        )
        """
    )
    conn.execute(
        """
        INSERT INTO transactions (
            id, transaction_type, amount, description, transaction_date,
            input_source, language, is_demo, is_deleted, created_at, updated_at
        ) VALUES (1, 'sale', 500.0, 'Legacy sale', '2026-11-27', 'manual', 'en', 0, 0, '2026-11-27', '2026-11-27')
        """
    )
    conn.commit()
    conn.close()

    eng = create_engine(f"sqlite:///{legacy_db.as_posix()}", future=True)
    ensure_schema_migrations(eng)

    inspector = inspect(eng)
    tx_cols = {c["name"] for c in inspector.get_columns("transactions")}
    assert {"batch_id", "sale_total_amount", "sale_received_amount", "sale_balance_due"} <= tx_cols
    assert "invoices" in inspector.get_table_names()

    with eng.connect() as c:
        row = c.exec_driver_sql("SELECT amount, description FROM transactions WHERE id=1").fetchone()
        assert row == (500.0, "Legacy sale")
    eng.dispose()
