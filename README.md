# VoiceLedger — Speak. Record. Understand. Grow.

**Hackathon:** Scaler × Wispr Flow – India Runs on Voice (Round 2)  
**Theme:** Livelihoods and Small Business  

VoiceLedger is a voice-first bookkeeping assistant designed for Indian kirana shopkeepers, street vendors, small retailers, and local service providers. Instead of typing into complicated accounting software while serving customers, business owners dictate daily sales, expenses, customer credit, and repayments into VoiceLedger using **Wispr Flow** in **English, Tamil (தமிழ்), or Tanglish**.

---

## Core Features

- **Voice-First Wispr Flow Workflow:** Prominent, focusable multiline transcript field compatible with Wispr Flow external dictation on Android and desktop browsers (plus manual typing/paste fallback and optional browser Web Speech fallback where supported). No fake microphone animations or invented Wispr APIs.
- **Transparent Bilingual Parsing:** Deterministic rule-based parser supporting English, Tamil Unicode (`ரவி 500 ரூபாய் கடன் வாங்கினார்.`), and Tanglish (`Innaiku 500 rupees petrol expense.`) with explicit missing/uncertain field detection.
- **Mandatory Review & Correction Before Saving:** Every parsed draft must be reviewed and confirmed by the user. Every field (type, amount, description, customer, date) is editable, and accidental duplicate submissions are blocked.
- **Accurate Credit vs. Cash Separation:**
  - `credit_given` is recorded as a **customer receivable**, never inflated into cash sales.
  - `repayment` is cash received that **reduces** the customer's outstanding balance.
  - `Net Recorded Cash Movement = Sales + Repayments − Expenses` (explicitly distinguished from accounting profit).
- **Database-Derived Dashboard, History, Ledger & Reports:** All totals, charts, and voice-based answers query saved SQLite records directly.
- **Clearly Labelled Demo Mode:** Starts with a clean empty state (`₹0`) and provides one-click `[DEMO]` sample data loading and removal without mixing unlabelled demo records with real shopkeeper entries.

> **Out of Scope:** Inventory/stock management and product catalogues are intentionally excluded in this Round 2 prototype.

---

## Project Structure

```text
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI entrypoint & SQLite init
│   │   ├── config.py          # Zero-secret environment configuration
│   │   ├── database.py        # SQLAlchemy engine & session management
│   │   ├── models.py          # Customer, Transaction, AppSetting ORM models
│   │   ├── schemas.py         # Pydantic v2 validation schemas
│   │   ├── parser.py          # Transparent English/Tamil/Tanglish parser
│   │   ├── query_engine.py    # Live SQLite summaries, credit ledger & voice QA
│   │   ├── seed_demo.py       # Clearly labelled [DEMO] sample data loader/cleaner
│   │   └── routers/           # health, voice, transactions, customers, reports, settings
│   ├── tests/
│   │   ├── conftest.py
│   │   ├── test_parser.py
│   │   └── test_api.py
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── api/client.ts
│   │   ├── context/AppContext.tsx
│   │   ├── components/
│   │   └── pages/             # Dashboard, Voice, Review, Saved, Ledger, History, Reports, Settings
│   ├── Dockerfile
│   ├── nginx.conf
│   └── package.json
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DEMO_SCRIPT.md
│   └── PITCH_DECK.md
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## Quick Start with Docker Compose (Recommended)

VoiceLedger starts cleanly **without a `.env` file or any external API keys**:

```bash
docker compose up --build
```

- **Frontend UI:** `http://localhost:5173`
- **Backend API:** `http://localhost:8000`
- **Health Check:** `http://localhost:8000/api/health`
- **Persistent SQLite Volume:** `voiceledger_data` mounted at `/app/data/voiceledger.db`

To stop without losing saved data:
```bash
docker compose down
```

---

## Local Development Setup (Without Docker)

### Prerequisites
- Python 3.11+
- Node.js 20+ and npm

### 1. Start the Backend (FastAPI + SQLite)
```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 2. Start the Frontend (React + Vite + Tailwind)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in desktop Chrome or Android Chrome.

---

## Running Tests & Builds

### Backend Unit & API Tests
```bash
cd backend
.\.venv\Scripts\pytest.exe -v
```

### Frontend Production Build
```bash
cd frontend
npm run build
```

---

## Optional Environment Variables

See `.env.example` for all supported overrides. None are required for initial startup:

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_NAME` | `VoiceLedger` | Application display name |
| `APP_ENV` | `development` | Runtime environment label |
| `DATABASE_URL` | `sqlite:///./data/voiceledger.db` | SQLAlchemy database URL |
| `CORS_ORIGINS` | `http://localhost:5173,...` | Allowed frontend origins |
| `VITE_API_BASE_URL` | `""` (empty, uses proxy) | Optional explicit API base URL |
| `VITE_PROXY_TARGET` | `http://127.0.0.1:8000` | Vite dev server `/api` proxy target |

---

## Wispr Flow Demo Flow (Manual Testing)

1. Open **Voice Assistant** (`http://localhost:5173`).
2. Tap **Focus Input Box** (or tap inside the multiline transcript box).
3. Activate **Wispr Flow** on your device and speak:
   - `"Today sales 2000 rupees."`
   - `"Innaiku 500 rupees petrol expense."`
   - `"ரவி 500 ரூபாய் கடன் வாங்கினார்."`
   - `"Ravi paid back 200 rupees."`
4. Tap **Interpret Transcript**, verify/edit any field on the **Transaction Review** screen, and tap **Confirm & Save**.
5. Ask questions in Voice Assistant:
   - `"How much did I earn today?"`
   - `"ரவி எவ்வளவு கடன் வாங்கியிருக்கிறார்?"`
6. Check **Dashboard**, **Customer Ledger**, **Transaction History** (edit/correction), and **Reports**.
