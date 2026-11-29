"""Regression & E2E API tests covering aliases, financial integrity, invoice sync, and migrations."""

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
    assert client.get("/api/transactions").json() == []


def test_customer_aliases_and_no_accidental_merge(client):
    c1 = client.post("/api/customers", json={"name": "Raghul", "phone": "9876543210"}).json()
    c2 = client.post("/api/customers", json={"name": "Ravi"}).json()
    c3 = client.post("/api/customers", json={"name": "Ravi Kumar"}).json()
    assert c2["id"] != c3["id"]

    # Phonetic misrecognition Ragon -> suggests Raghul without silent overwrite
    p1 = client.post(
        "/api/voice/parse",
        json={"transcript": "Ragon 500 rupees credit", "alternatives": ["Raghul 500 rupees credit"]},
    ).json()
    assert p1["draft"]["customer_name"] == "Ragon"
    assert any(s["name"] == "Raghul" for s in p1["draft"]["suggested_customers"])

    # Confirm alias "Ragon" and Tamil alias "ராகுல்" for Raghul
    a1 = client.post(f"/api/customers/{c1['id']}/aliases", json={"alias": "Ragon"})
    assert a1.status_code == 201
    a2 = client.post(f"/api/customers/{c1['id']}/aliases", json={"alias": "ராகுல்"})
    assert a2.status_code == 201

    p2 = client.post("/api/voice/parse", json={"transcript": "ராகுல் 300 ரூபாய் கடன் வாங்கினார்."}).json()
    assert p2["draft"]["matched_customer_id"] == c1["id"]
    assert p2["draft"]["customer_name"] == "Raghul"

    # Vocabulary correction persistence
    v1 = client.post(
        "/api/voice/vocabulary",
        json={"spoken_phrase": "petrole", "corrected_phrase": "petrol", "category": "business_term"},
    )
    assert v1.status_code == 201
    p3 = client.post("/api/voice/parse", json={"transcript": "Innaiku 200 rupees petrole expense"}).json()
    assert "petrol" in p3["corrected_transcript"].lower()


def test_full_ledger_and_repayment_validation(client):
    client.post(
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
    client.post(
        "/api/transactions",
        json={
            "transaction_type": "expense",
            "amount": 500,
            "description": "Petrol expense",
            "transaction_date": TODAY,
            "client_request_id": "req-exp-1",
        },
    )
    client.post(
        "/api/transactions",
        json={
            "transaction_type": "credit_given",
            "amount": 500,
            "description": "ரவி மளிகை கடன்",
            "customer_name": "ரவி",
            "customer_phone": "9876543210",
            "transaction_date": TODAY,
            "client_request_id": "req-cred-1",
        },
    )

    # Repayment exceeding outstanding balance (600 > 500) must be rejected
    over_rep = client.post(
        "/api/transactions",
        json={
            "transaction_type": "repayment",
            "amount": 600,
            "description": "Too much repayment",
            "customer_name": "ரவி",
            "transaction_date": TODAY,
            "client_request_id": "req-over-rep",
        },
    )
    assert over_rep.status_code == 422

    # Valid repayment 200 <= 500 succeeds
    ok_rep = client.post(
        "/api/transactions",
        json={
            "transaction_type": "repayment",
            "amount": 200,
            "description": "ரவி திருப்பி கொடுத்தார்",
            "customer_name": "ரவி",
            "transaction_date": TODAY,
            "client_request_id": "req-rep-1",
        },
    )
    assert ok_rep.status_code == 201

    dash = client.get("/api/reports/dashboard").json()
    assert dash["today_sales"] == 2000.0
    assert dash["today_expenses"] == 500.0
    assert dash["today_repayments"] == 200.0
    assert dash["today_credit_given"] == 500.0
    assert dash["today_net_cash_movement"] == 1700.0
    assert dash["total_outstanding_credit"] == 300.0


def test_linked_partial_sale_edit_delete_and_invoice_sync(client):
    ps = client.post(
        "/api/transactions/partial-sale",
        json={
            "total_amount": 1000,
            "received_amount": 400,
            "description": "ரவி மளிகை சாமான்",
            "customer_name": "ரவி",
            "customer_phone": "9876501234",
            "transaction_date": TODAY,
            "client_request_id": "ps-sync-1",
        },
    ).json()
    batch_id = ps["batch_id"]
    cash_tx_id = ps["created_transactions"][0]["id"]
    credit_tx_id = ps["created_transactions"][1]["id"]

    inv = client.post("/api/invoices", json={"transaction_id": cash_tx_id}).json()
    assert inv["total_amount"] == 1000.0
    assert inv["received_amount"] == 400.0
    assert inv["balance_due"] == 600.0

    # Unsafe single-leg type change and unsafe single-leg delete are blocked
    bad_type = client.put(f"/api/transactions/{cash_tx_id}", json={"transaction_type": "expense"})
    assert bad_type.status_code == 400
    bad_del = client.delete(f"/api/transactions/{cash_tx_id}?confirm=true")
    assert bad_del.status_code == 400

    # Atomic partial-sale batch edit updates both legs AND syncs linked invoice
    updated_ps = client.put(
        f"/api/transactions/partial-sale/{batch_id}",
        json={
            "total_amount": 1200,
            "received_amount": 700,
            "description": "ரவி மளிகை திருத்தம்",
            "customer_name": "ரவி",
            "transaction_date": TODAY,
        },
    )
    assert updated_ps.status_code == 200
    assert updated_ps.json()["balance_due"] == 500.0

    synced_inv = client.get(f"/api/invoices/{inv['id']}").json()
    assert synced_inv["status"] == "active"
    assert synced_inv["total_amount"] == 1200.0
    assert synced_inv["received_amount"] == 700.0
    assert synced_inv["balance_due"] == 500.0

    dash = client.get("/api/reports/dashboard").json()
    assert dash["today_sales"] == 700.0
    assert dash["total_outstanding_credit"] == 500.0

    # Atomic batch delete removes both rows and voids linked invoice WHILE preserving original amounts
    del_batch = client.delete(f"/api/transactions/{credit_tx_id}?confirm=true&delete_batch=true")
    assert del_batch.status_code == 200
    assert client.get("/api/transactions").json() == []
    voided_inv = client.get(f"/api/invoices/{inv['id']}").json()
    assert voided_inv["status"] == "voided"
    assert voided_inv["total_amount"] == 1200.0
    assert voided_inv["received_amount"] == 700.0
    assert voided_inv["balance_due"] == 500.0

    # Voided invoice is excluded from active invoice summary totals
    inv_sum = client.get("/api/invoices/summary").json()
    assert inv_sum["active_count"] == 0
    assert inv_sum["voided_count"] == 1
    assert inv_sum["active_total_amount"] == 0.0

    # Active filter hides voided; Voided filter shows it
    assert client.get("/api/invoices?status=active").json() == []
    assert len(client.get("/api/invoices?status=voided").json()) == 1

    # Archive and restore voided invoice safely without modifying customer balance or transactions
    arch = client.post(f"/api/invoices/{inv['id']}/archive")
    assert arch.status_code == 200
    assert arch.json()["status"] == "archived"
    assert len(client.get("/api/invoices?status=archived").json()) == 1

    rest = client.post(f"/api/invoices/{inv['id']}/restore")
    assert rest.status_code == 200
    assert rest.json()["status"] == "voided"

    # Real (non-demo) invoice cannot be permanently deleted
    real_del = client.delete(f"/api/invoices/{inv['id']}?confirm=true")
    assert real_del.status_code == 403


def test_demo_invoice_permanent_delete_with_confirmation(client):
    client.post("/api/demo/load")
    demo_tx = next(
        t for t in client.get("/api/transactions").json() if t["is_demo"] and t["transaction_type"] != "expense"
    )
    demo_inv = client.post("/api/invoices", json={"transaction_id": demo_tx["id"]}).json()
    assert demo_inv["is_demo"] is True

    # Cannot archive active invoice
    assert client.post(f"/api/invoices/{demo_inv['id']}/archive").status_code == 400
    # Requires confirm=true
    assert client.delete(f"/api/invoices/{demo_inv['id']}").status_code == 400
    # Confirmed demo invoice deletion succeeds without altering transactions
    tx_count_before = len(client.get("/api/transactions").json())
    assert client.delete(f"/api/invoices/{demo_inv['id']}?confirm=true").status_code == 200
    assert len(client.get("/api/transactions").json()) == tx_count_before
    assert client.get(f"/api/invoices/{demo_inv['id']}").status_code == 404


def test_standalone_transaction_edit_updates_sale_metadata_and_invoice(client):
    tx = client.post(
        "/api/transactions",
        json={
            "transaction_type": "sale",
            "amount": 1000,
            "description": "Rice sale",
            "customer_name": "Meena",
            "transaction_date": TODAY,
            "client_request_id": "standalone-1",
        },
    ).json()
    inv = client.post("/api/invoices", json={"transaction_id": tx["id"]}).json()

    edited = client.put(
        f"/api/transactions/{tx['id']}",
        json={"amount": 1250, "description": "Corrected rice sale"},
    ).json()
    assert edited["sale_total_amount"] == 1250.0
    assert edited["sale_received_amount"] == 1250.0
    assert edited["sale_balance_due"] == 0.0

    synced = client.get(f"/api/invoices/{inv['id']}").json()
    assert synced["total_amount"] == 1250.0
    assert synced["received_amount"] == 1250.0
    assert synced["description"] == "Corrected rice sale"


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
    tables = set(inspector.get_table_names())
    assert {"invoices", "customer_aliases", "vocabulary_corrections"} <= tables

    with eng.connect() as c:
        row = c.exec_driver_sql("SELECT amount, description FROM transactions WHERE id=1").fetchone()
        assert row == (500.0, "Legacy sale")
    eng.dispose()


def test_database_url_normalization():
    from app.config import _normalize_database_url

    assert _normalize_database_url("postgres://user:pass@ep.neon.tech/neondb?sslmode=require").startswith(
        "postgresql+psycopg://"
    )
    assert _normalize_database_url("postgresql://user:pass@ep.neon.tech/neondb").startswith(
        "postgresql+psycopg://"
    )


def test_public_demo_multi_session_isolation(client, db_session, monkeypatch):
    from fastapi.testclient import TestClient

    from app.config import settings
    from app.database import get_db
    from app.main import app
    from app.session import SESSION_COOKIE_NAME

    monkeypatch.setattr(settings, "PUBLIC_DEMO_MODE", True)
    monkeypatch.setattr(settings, "SESSION_SECRET", "test-only-isolation-secret-key-123456")

    def override_db():
        yield db_session

    app.dependency_overrides[get_db] = override_db
    try:
        with TestClient(app) as client_a, TestClient(app) as client_b:
            s_a = client_a.get("/api/session")
            s_b = client_b.get("/api/session")
            assert s_a.status_code == 200 and s_a.json()["public_demo_mode"] is True
            assert s_b.status_code == 200 and s_b.json()["public_demo_mode"] is True
            assert s_a.cookies.get(SESSION_COOKIE_NAME) != s_b.cookies.get(SESSION_COOKIE_NAME)

            # Session A creates shop settings, credit transaction, and invoice for Ravi
            assert client_a.put("/api/settings", json={"business_name": "Session A Store"}).status_code == 200
            tx_a = client_a.post(
                "/api/transactions",
                json={
                    "transaction_type": "credit_given",
                    "amount": 500,
                    "description": "Rice 10kg",
                    "customer_name": "Ravi",
                    "transaction_date": TODAY,
                    "input_source": "manual",
                    "language": "en",
                },
            )
            assert tx_a.status_code == 201
            tx_a_id = tx_a.json()["id"]
            cust_a_id = tx_a.json()["customer_id"]

            inv_a = client_a.post("/api/invoices", json={"transaction_id": tx_a_id})
            assert inv_a.status_code == 201
            inv_a_id = inv_a.json()["id"]
            inv_a_num = inv_a.json()["invoice_number"]

            # Session B must see completely empty state and default settings
            assert client_b.get("/api/transactions").json() == []
            assert client_b.get("/api/customers").json() == []
            assert client_b.get("/api/invoices").json() == []
            assert client_b.get("/api/settings").json()["business_name"] == "Sri Lakshmi Kirana Store"
            q_b = client_b.post("/api/voice/query", json={"question": "How much does Ravi owe?"}).json()
            assert q_b["records_count"] == 0

            # Session B cannot read, mutate, or delete Session A IDs
            assert client_b.get(f"/api/transactions/{tx_a_id}").status_code == 404
            assert client_b.put(f"/api/transactions/{tx_a_id}", json={"amount": 1}).status_code == 404
            assert client_b.delete(f"/api/transactions/{tx_a_id}?confirm=true").status_code == 404
            assert client_b.get(f"/api/customers/{cust_a_id}").status_code == 404
            assert client_b.get(f"/api/invoices/{inv_a_id}").status_code == 404

            # Session B can independently use the exact same customer name & invoice sequence
            tx_b = client_b.post(
                "/api/transactions",
                json={
                    "transaction_type": "credit_given",
                    "amount": 250,
                    "description": "Sugar 5kg",
                    "customer_name": "Ravi",
                    "transaction_date": TODAY,
                    "input_source": "manual",
                    "language": "en",
                },
            )
            assert tx_b.status_code == 201
            assert tx_b.json()["customer_id"] != cust_a_id
            inv_b = client_b.post("/api/invoices", json={"transaction_id": tx_b.json()["id"]})
            assert inv_b.status_code == 201
            assert inv_b.json()["invoice_number"] == inv_a_num

            # Tampered session cookies must be rejected with 401
            tampered = TestClient(app)
            tampered.cookies.set(SESSION_COOKIE_NAME, "0" * 32 + ".tamperedsig")
            assert tampered.get("/api/transactions").status_code == 401
    finally:
        app.dependency_overrides.clear()

