# VoiceLedger — Technical Architecture

## 1. System Overview

VoiceLedger uses a clean, local-first, zero-external-API-key client-server architecture:

```text
[Android / Desktop Browser]
   └── Wispr Flow OS/Keyboard Dictation -> Multiline <textarea>
   └── React + Vite + Tailwind SPA (port 5173)
          │
          │ HTTP JSON (/api/* via Vite proxy in dev, Nginx in Docker)
          ▼
[FastAPI Backend (port 8000)]
   ├── /api/voice/parse      -> parser.py (EN/TA/Tanglish deterministic parser)
   ├── /api/voice/query      -> query_engine.py (SQLite-backed bilingual answers)
   ├── /api/transactions     -> CRUD, edit/correction, idempotent duplicate guard, soft delete
   ├── /api/customers        -> Customer credit & repayment ledger
   ├── /api/reports/*        -> Dashboard KPIs & date-filtered daily trends
   └── /api/settings, /demo  -> Shop profile & clearly tagged [DEMO] seeding
          │
          ▼
[SQLite Database (/app/data/voiceledger.db)]
   ├── customers             (unique normalized_name, is_demo)
   ├── transactions          (type, amount, customer_id FK, client_request_id, is_demo, is_deleted)
   └── app_settings          (business_name, owner_name, preferred_language)
```

## 2. Wispr Flow Compatibility Design

Wispr Flow operates at the OS / keyboard level by inserting speech-to-text transcripts into whichever standard text field currently holds input focus.

- **No fabricated Wispr API/SDK:** VoiceLedger does not claim or mock a private Wispr API.
- **Standard Multiline `<textarea>`:** Accepts Wispr Flow insertion, manual typing, Tamil Unicode IME, and paste on both Android Chrome and desktop browsers.
- **Transcript Preservation:** Transcripts are stored in React context across navigation and parse failures so shopkeepers never lose dictated text.
- **Optional Browser Fallback:** Only if `SpeechRecognition` / `webkitSpeechRecognition` is exposed by the browser is a secondary fallback mic button shown.

## 3. Financial Semantics & Data Integrity

1. **Four Distinct Transaction Types:**
   - `sale`: Cash business income (`+ Cash In`)
   - `expense`: Cash business expense (`- Cash Out`)
   - `credit_given`: Receivable owed by a customer (`+ Receivable`, **never** added to cash sales)
   - `repayment`: Cash received from a customer (`+ Cash In`, **reduces** customer outstanding balance)
2. **Net Recorded Cash Movement:**
   $$\text{Net Recorded Cash Movement} = \text{Sales} + \text{Repayments} - \text{Expenses}$$
   Explicitly labelled as cash movement rather than accounting profit.
3. **Duplicate Submission Protection:**
   - Each review draft generates a UUID `client_request_id` enforced as `UNIQUE` in SQLite (`409 Conflict` on replay).
   - Rapid identical submissions without a unique key within 10 seconds are also rejected (`409 Conflict`).
4. **Audit-Safe Correction & Deletion:**
   - Editing any transaction recalculates all dashboard, customer balance, and report summaries from live SQL queries.
   - Deletion requires explicit confirmation (`?confirm=true`) and performs a soft delete (`is_deleted = True`, `deleted_at` timestamp).
