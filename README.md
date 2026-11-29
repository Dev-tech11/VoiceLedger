# VoiceLedger — Speak. Record. Understand. Grow.

**Hackathon:** Scaler × Wispr Flow – India Runs on Voice (Round 2)  
**Theme:** Livelihoods and Small Business  
**Live Prototype:** `https://voiceledger-one.vercel.app` (public HTTPS hackathon demo on Vercel + Neon PostgreSQL with isolated guest sessions)  
**Public Repository:** `https://github.com/Dev-tech11/VoiceLedger` (`main` for Docker/SQLite, `vercel-deployment` for Vercel + Neon PostgreSQL)

VoiceLedger is a voice-first bookkeeping and invoicing assistant for Indian kirana shopkeepers, street vendors, small retailers, and local service providers. Merchants speak or dictate daily sales, expenses, partial payments, customer credit, and repayments in **English (`en-IN`), Tamil (`ta-IN`), or Tanglish** using the built-in Dashboard microphone or **Wispr Flow**.

---

## Core Capabilities

- **Voice-First Dashboard:** Large circular microphone button above the fold triggering real browser `SpeechRecognition` (`en-IN` / `ta-IN` with interim results, multiple speech alternatives, and duplicate-word filtering) alongside a focused **Wispr Flow** multiline transcript box. Both paths use the exact same processing and review pipeline.
- **Smart Correction & Bilingual Customer Identity:**
  - Phonetic & Tamil-to-Latin cross-script suggestions (e.g., `"Ragon"` suggests `"Raghul"`; `"ராகுல்"` suggests `"Raghul"` without silently overwriting customer identity).
  - Optional persistent confirmed aliases (`customer_aliases`) and remembered vocabulary corrections (`vocabulary_corrections`) saved only after explicit user confirmation.
  - Currency-prioritized parser (`"Ravi bought 2 kg rice for 120 rupees"` extracts `₹120`, not `2`), Indian numbers (`1,25,000`, `1.5 lakh`, `இரண்டாயிரத்து ஐநூறு`), and ambiguity clarification (`"Ravi 200 rupees"` prompts for transaction type).
- **Mandatory Review, Financial Integrity & Duplicate Protection:**
  - Every transaction passes through an editable Review screen (`Confirm & Save`) with UUID `client_request_id` idempotency.
  - Atomic partial-payment sales (`sale` cash leg + `credit_given` receivable leg without double counting), linked batch edit/delete protection, and repayment validation against outstanding credit.
- **Voice-to-Invoice, Tamil PDF & WhatsApp Sharing:**
  - Persistent sequential invoices (`INV-YYYYMMDD-0001`) linked to saved transactions—automatically synchronized or voided when linked transactions are edited or deleted.
  - Multi-page A4 PDF preview, download, print, and Web Share API sharing (with automatic PDF download + `wa.me` chat fallback when native file sharing or popups are blocked), plus Android Chrome single-contact picker (`navigator.contacts.select`).
- **Clearly Labelled Demo Mode:** Starts cleanly at `₹0` and isolates `[DEMO]` sample entries from real shopkeeper records.

> **Out of Scope:** Inventory/stock management, GST tax filing, multi-user authentication, and paid WhatsApp/LLM APIs.

---

## Startup with Docker Compose

VoiceLedger starts without any `.env` file or paid API keys:

```bash
docker compose up --build
```

- **Frontend UI:** `http://localhost:5173`
- **Backend API:** `http://localhost:8000`
- **Health Check:** `http://localhost:8000/api/health`
- **Persistent SQLite Volume:** `voiceledger_data` (`/app/data/voiceledger.db`)

Stop without removing saved SQLite records:
```bash
docker compose down
```

---

## Local Development Setup (Without Docker)

### Backend (FastAPI + SQLite)
```bash
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1   # Windows PowerShell (or: source .venv/bin/activate on macOS/Linux)
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### Frontend (React + Vite + Tailwind)
```bash
cd frontend
npm install
npm run dev
```

---

## Accessing VoiceLedger from an Android Phone

**Important:** `http://localhost:5173` on an Android phone points to the *phone itself*, not your laptop.

1. Connect your laptop and Android phone to the same Wi-Fi network (or use USB debugging `adb reverse tcp:5173 tcp:5173`).
2. When using LAN Wi-Fi, open the laptop's LAN IP printed by Vite (e.g., `http://192.168.x.x:5173`).
3. **Browser Microphone / Contact Picker Note:** Android Chrome restricts `SpeechRecognition` and `navigator.contacts` to secure contexts (`https://` or `http://localhost`). For full Android Chrome mic & Contact Picker testing against a laptop server, use `adb reverse tcp:5173 tcp:5173` and open `http://localhost:5173` on the phone, or serve over HTTPS. **Wispr Flow dictation** into the multiline text field works over plain LAN HTTP as well.

---

## Running Tests & Builds

```bash
# Backend unit & API regression suite
cd backend
.\.venv\Scripts\pytest.exe -v

# Frontend TypeScript check + production build
cd frontend
npm run build
```

---

## Known Limitations & Deployment Notes (Honest Disclosure)

- **Cloud Demo vs. Local Docker Storage:**
  - **Local / Docker (`main` & `vercel-deployment` via `docker compose up --build`):** Uses persistent local SQLite (`voiceledger_data` Docker volume at `/app/data/voiceledger.db`) without `.env` files or API keys.
  - **Live Vercel Prototype (`https://voiceledger-one.vercel.app` on `vercel-deployment`):** Runs Vite static frontend + FastAPI Python Serverless Functions backed by **Neon PostgreSQL** (`free_v3`), with HMAC-signed `HttpOnly` cookie session isolation (`PUBLIC_DEMO_MODE=true`) so each visitor gets an isolated workspace without accounts. Please enter synthetic demo data only; no private local records are migrated to the cloud.
- **Speech Recognition:** Browser `SpeechRecognition` quality depends on Chrome/device microphone and internet connectivity; mixed Tamil-English speech is never 100% accurate, which is why VoiceLedger preserves original transcripts and requires review before saving.
- **WhatsApp Sharing:** Desktop WhatsApp web links cannot attach a PDF file automatically via URL; VoiceLedger downloads the PDF and opens `wa.me` with a pre-filled summary so the merchant attaches the file manually.
