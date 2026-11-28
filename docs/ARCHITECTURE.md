# VoiceLedger — Technical Architecture

## 1. System Overview

VoiceLedger is an unauthenticated local-first prototype using React/Vite, FastAPI, and SQLite:

```text
[Android Chrome / Desktop Browser]
   ├── Built-in Web Speech API (en-IN / ta-IN, maxAlternatives=5, interim+final)
   ├── Wispr Flow OS/Keyboard Dictation -> Multiline <textarea>
   └── React + Vite + Tailwind SPA (port 5173)
          │  HTTP JSON (/api/* via Vite proxy in dev, Nginx in Docker)
          ▼
[FastAPI Backend (port 8000)]
   ├── /api/voice/parse      -> parser.py + phonetics.py (EN/TA/Tanglish + aliases + vocab)
   ├── /api/voice/vocabulary -> Confirmed spoken -> corrected phrase memory
   ├── /api/voice/query      -> query_engine.py (SQLite-backed bilingual answers)
   ├── /api/transactions     -> CRUD, atomic partial-sale batching, repayment validation
   ├── /api/customers        -> Customer credit ledger, phone contacts, confirmed aliases
   ├── /api/invoices         -> Persistent sequential invoices synced on transaction edits
   └── /api/reports/*        -> Live dashboard KPIs & date-filtered daily trends
          │
          ▼
[SQLite Database (/app/data/voiceledger.db)]
   ├── customers             (unique normalized_name, phone, is_demo)
   ├── customer_aliases      (unique normalized_alias -> customer_id FK)
   ├── vocabulary_corrections(unique normalized_spoken -> corrected_phrase)
   ├── transactions          (type, amount, batch_id, sale_total/received/balance, client_request_id)
   ├── invoices              (unique invoice_number, transaction_id/batch_id, status active|voided)
   └── app_settings          (business_name, owner_name, preferred_language)
```

## 2. Intelligent Recognition & Correction Pipeline

1. **Multi-Hypothesis Capture:** `useSpeechRecognition.ts` captures `interimResults`, `maxAlternatives=5`, and `confidence`, deduplicates consecutive Android duplicate final events, and supports `en-IN` and `ta-IN`.
2. **Wispr Flow Compatibility:** Wispr Flow inserts dictated text directly into the focused `<textarea>` without any private API or SDK. Both microphone and Wispr Flow feed the identical `/api/voice/parse` pipeline.
3. **Phonetic & Cross-Script Matching (`phonetics.py`):**
   - Transliterates Tamil Unicode (`ரவி` -> `ravi`, `ராகுல்` -> `rakul`) and normalizes Indian-English consonant skeletons (`"Ragon"` vs `"Raghul"`).
   - Never silently overwrites customer identity, amount, type, or phone number. Unconfirmed matches surface as suggestion chips; confirmed aliases and vocabulary fixes persist only when the user explicitly opts in.
4. **Currency-Prioritized Parsing (`parser.py`):**
   - Masks quantities (`2 kg`, `5 packets`, `3 கிலோ`) before numeric extraction so `"Ravi bought 2 kg rice for 120 rupees"` extracts `₹120`.
   - Leaves ambiguous utterances (`"Ravi 200 rupees"`) unclassified (`intent="uncertain"`) and asks for clarification.

## 3. Financial & Invoice Synchronization Integrity

- **Distinct Accounting Semantics:** `sale` (`+ Cash`), `expense` (`- Cash`), `credit_given` (`+ Receivable`, never cash), `repayment` (`+ Cash`, `- Receivable`, validated against current outstanding credit).
- **Atomic Partial-Payment Sales:** `POST /api/transactions/partial-sale` creates linked `sale` + `credit_given` entries under one `batch_id` inside one commit. Single-leg type changes or partial deletions are blocked unless edited/deleted atomically across the batch.
- **Invoice Synchronization Policy:** Editing any transaction or partial-sale batch updates linked invoices' totals, received amount, balance due, customer, and date automatically; deleting a transaction or converting it to an expense marks linked invoices `status="voided"` with a `sync_note`.
- **Safe Migrations:** `ensure_schema_migrations()` in `database.py` inspects `PRAGMA table_info` and adds new tables/columns without wiping existing SQLite records.
