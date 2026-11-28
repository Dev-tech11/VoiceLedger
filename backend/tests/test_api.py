"""End-to-end API tests covering transactions, credit ledger, Tamil Unicode, duplicates, and reports."""

from datetime import date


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

    # Cancelling / not confirming means DB stays empty
    list_resp = client.get("/api/transactions")
    assert list_resp.status_code == 200
    assert list_resp.json() == []


def test_full_ledger_calculations_and_credit_separation(client):
    # 1. Sale: 2000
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

    # 2. Expense: 500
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

    # 3. Customer Credit (Tamil Unicode): ரவி 500
    r3 = client.post(
        "/api/transactions",
        json={
            "transaction_type": "credit_given",
            "amount": 500,
            "description": "ரவி மளிகை கடன்",
            "customer_name": "ரவி",
            "transaction_date": TODAY,
            "raw_transcript": "ரவி 500 ரூபாய் கடன் வாங்கினார்.",
            "language": "ta",
            "client_request_id": "req-cred-1",
            "input_source": "wispr_flow",
        },
    )
    assert r3.status_code == 201
    assert r3.json()["customer_name"] == "ரவி"

    # 4. Repayment from ரவி: 200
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

    # Dashboard calculations:
    # Sales = 2000 (NOT 2500! credit_given is receivable, not cash income)
    # Expenses = 500
    # Repayments = 200
    # Net cash movement = 2000 + 200 - 500 = 1700
    # Outstanding credit = 500 - 200 = 300
    dash = client.get("/api/reports/dashboard").json()
    assert dash["today_sales"] == 2000.0
    assert dash["today_expenses"] == 500.0
    assert dash["today_repayments"] == 200.0
    assert dash["today_credit_given"] == 500.0
    assert dash["today_net_cash_movement"] == 1700.0
    assert dash["total_outstanding_credit"] == 300.0

    # Customer ledger check
    customers = client.get("/api/customers").json()
    assert len(customers) == 1
    assert customers[0]["name"] == "ரவி"
    assert customers[0]["total_credit_given"] == 500.0
    assert customers[0]["total_repaid"] == 200.0
    assert customers[0]["outstanding_balance"] == 300.0

    # Voice query: daily sales
    q_sales = client.post("/api/voice/parse", json={"transcript": "How much did I earn today?"})
    assert q_sales.status_code == 200
    assert q_sales.json()["intent"] == "query"
    assert q_sales.json()["answer"]["metrics"]["sales"] == 2000.0

    # Voice query: Tamil customer balance
    q_cust = client.post(
        "/api/voice/parse",
        json={"transcript": "ரவி எவ்வளவு கடன் வாங்கியிருக்கிறார்?"},
    )
    assert q_cust.status_code == 200
    ans = q_cust.json()["answer"]
    assert ans["customer_name"] == "ரவி"
    assert ans["metrics"]["outstanding_balance"] == 300.0


def test_transaction_correction_updates_summaries(client):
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
    assert body["description"] == "Corrected petrol expense"

    dash = client.get("/api/reports/dashboard").json()
    assert dash["today_sales"] == 0.0
    assert dash["today_expenses"] == 350.0
    assert dash["today_net_cash_movement"] == -350.0


def test_duplicate_submission_protection(client):
    payload = {
        "transaction_type": "sale",
        "amount": 750,
        "description": "Evening counter",
        "transaction_date": TODAY,
        "client_request_id": "dup-key-123",
    }
    first = client.post("/api/transactions", json=payload)
    assert first.status_code == 201

    second = client.post("/api/transactions", json=payload)
    assert second.status_code == 409

    # Also test rapid identical submission without client_request_id
    no_key_payload = {
        "transaction_type": "expense",
        "amount": 120,
        "description": "Tea",
        "transaction_date": TODAY,
    }
    assert client.post("/api/transactions", json=no_key_payload).status_code == 201
    assert client.post("/api/transactions", json=no_key_payload).status_code == 409


def test_validation_invalid_and_missing_values(client):
    # Negative amount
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

    # Credit without customer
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

    # Empty description
    r_empty_desc = client.post(
        "/api/transactions",
        json={
            "transaction_type": "sale",
            "amount": 100,
            "description": "   ",
            "transaction_date": TODAY,
        },
    )
    assert r_empty_desc.status_code == 422


def test_audit_safe_delete_and_demo_isolation(client):
    # Load demo data
    demo_res = client.post("/api/demo/load")
    assert demo_res.status_code == 200
    assert demo_res.json()["inserted_transactions"] > 0

    # Add a real transaction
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

    # Delete without confirm fails
    bad_del = client.delete(f"/api/transactions/{real_tx['id']}")
    assert bad_del.status_code == 400

    # Clear demo data keeps real transaction intact
    clear_res = client.post("/api/demo/clear")
    assert clear_res.status_code == 200
    remaining = client.get("/api/transactions").json()
    assert len(remaining) == 1
    assert remaining[0]["id"] == real_tx["id"]

    # Confirmed delete removes real transaction
    ok_del = client.delete(f"/api/transactions/{real_tx['id']}?confirm=true")
    assert ok_del.status_code == 200
    assert client.get("/api/transactions").json() == []
