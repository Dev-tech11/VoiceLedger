# VoiceLedger — Round 2 Pitch Deck Content

> **Note on Format:** All text below is structured for direct export to a selectable-text PDF (≤ 30 pages, ≤ 10 MB) so every metric, source, and architectural detail remains searchable and readable.

---

## Slide 1: Title & Identity
- **Product:** VoiceLedger
- **Tagline:** Speak. Record. Understand. Grow.
- **Hackathon:** Scaler × Wispr Flow – India Runs on Voice (Round 2)
- **Theme:** Livelihoods and Small Business
- **Core Idea:** Voice-first bilingual (Tamil + English) bookkeeping assistant powered by Wispr Flow dictation for Indian micro and small businesses.

---

## Slide 2: The Problem
- Across India, millions of kirana stores, street vendors, tea stalls, and local service providers record daily sales, cash expenses, and customer *udhaar* (credit) in paper notebooks.
- **Why paper fails:** Pages tear or get lost, credit balances are miscalculated, and owners have no instant visibility into daily cash movement.
- **Why conventional accounting apps fail:** Small merchants serve customers continuously with busy hands; multi-field forms, English-only menus, and complex accounting jargon create high friction.

---

## Slide 3: Our Solution — VoiceLedger
- **Voice is the primary interface, not a decorative mic button.**
- Shopkeepers focus a clean multiline transcript field, activate **Wispr Flow**, and speak naturally in **English, Tamil (தமிழ்), or Tanglish**:
  - *"Today sales 2000 rupees."*
  - *"Innaiku 500 rupees petrol expense."*
  - *"ரவி 500 ரூபாய் கடன் வாங்கினார்."*
  - *"How much did I earn today?"*
- VoiceLedger interprets the transcript transparently, lets the owner review and edit any field, protects against duplicate saves, and updates a real SQLite ledger.

---

## Slide 4: Target Users
1. **Kirana & Provision Stores:** High daily footfall with frequent small-ticket cash sales and trusted neighbour credit (*udhaar*).
2. **Street Vendors & Tea/Snack Stalls:** Hands-busy operations needing 5-second voice logging between customers.
3. **Local Service Providers:** Tailors, electricians, mechanics, and small repair shops tracking parts expenses and customer dues.

---

## Slide 5: Addressable Market (With Credible Sources)
- **India MSME Base:** Over **63.05 million (6.3 crore) unincorporated non-agricultural MSMEs** across India according to the Ministry of MSME / NSS 73rd Round data (over 99% classified as micro-enterprises), with **50+ million Udyam & Udyam Assist registrations** reported by the Ministry of MSME (2024).
- **Unorganized Retail / Kirana Footprint:** Industry analyses (BCG / Retailers Association of India & Kearney / NITI Aayog retail studies) estimate **12–13 million kirana / traditional neighborhood retail outlets** in India, handling the vast majority of daily grocery and household commerce.
- **Initial Beachhead (SOM):** Tamil Nadu & urban/semi-urban bilingual merchants using Android smartphones—specifically targeting smartphone-enabled kirana and service micro-businesses comfortable with regional Tamil + English voice dictation.

---

## Slide 6: End-to-End Product Workflow
1. **Focus & Dictate:** Shopkeeper opens Voice Assistant on mobile Chrome or desktop and dictates via Wispr Flow into a standard multiline `<textarea>`.
2. **Transparent Parse:** Backend classifies intent (`sale`, `expense`, `credit_given`, `repayment`, or `query`), extracts amount, date, and customer, and flags any missing/uncertain fields.
3. **Review & Correct:** Owner edits any misrecognised amount, customer, type, or date—nothing is auto-saved.
4. **Confirm & Persist:** Explicit confirmation saves to SQLite with idempotent duplicate-submission protection.
5. **Understand:** Dashboard, Customer Credit Ledger, Reports, and spoken/readable Voice Answers reflect live database records.

---

## Slide 7: Technical Architecture
- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS + Lucide Icons (mobile-first bottom nav + desktop sidebar, Noto Sans Tamil typography).
- **Backend:** Python FastAPI + Pydantic v2 validation + SQLAlchemy 2 + deterministic bilingual parser (`parser.py`) + live aggregation engine (`query_engine.py`).
- **Database:** Persistent SQLite (`voiceledger.db`) stored in a dedicated Docker volume.
- **Deployment:** Single-command `docker compose up --build` (Nginx serving built frontend + proxying `/api` to FastAPI backend) with zero `.env` secrets required.

---

## Slide 8: Third-Party Dependencies & Truthful Wispr Integration
- **Wispr Flow:** Used strictly as intended—an external OS/keyboard dictation app inserting text into a standard focused HTML `<textarea>`. No invented or undocumented Wispr API/SDK is assumed.
- **Open-Source Runtime Stack:** FastAPI, Uvicorn, SQLAlchemy, Pydantic, React, Vite, Tailwind CSS, Lucide Icons, Nginx (all MIT/BSD/Apache permissive licenses).
- **Optional Browser APIs:** Web Speech API (`SpeechRecognition`) only as an optional secondary fallback when supported; `window.speechSynthesis` for reading answers aloud.

---

## Slide 9: API / Model Costs & Availability Risks
- **Zero Core LLM / Paid API Dependency:** Core parsing, credit ledger math, and voice Q&A run deterministically on the backend at **₹0 marginal inference cost** and work offline/locally once deployed.
- **Risks & Mitigations:**
  - *Mixed-language speech recognition errors:* Mitigated by mandatory Transaction Review screen, editable fields, and uncertain-field highlighting before database commit.
  - *Wispr Flow language/platform constraints:* Mitigated by supporting Tamil Unicode, Tanglish, English, manual paste/typing fallback, and browser mic fallback where available.
  - *Accidental double-taps on mobile networks:* Mitigated by UUID `client_request_id` idempotency and rapid-duplicate protection.

---

## Slide 10: Go-To-Market Strategy
1. **Local Merchant Associations & Kirana Clusters:** Onboard 50–100 pilot shops in Chennai / Coimbatore / Madurai markets with bilingual Tamil onboarding cards.
2. **WhatsApp & Short-Video Loops:** 30-second Tamil demo reels showing "Speak in Tamil -> Instant Customer Credit Balance" for neighborhood merchants.
3. **Zero-Friction Adoption:** Free mobile web app (no heavy ERP setup, no inventory migration required, works alongside existing Wispr Flow dictation).

---

## Slide 11: Livelihood Impact
- **Time Saved:** Replaces 20–30 minutes of end-of-day notebook reconciliation with 5-second voice entries during business hours.
- **Reduced Credit Leakage:** Separating *credit given* from *cash sales* prevents shopkeepers from confusing uncollected *udhaar* with real cash in hand and helps recover overdue balances faster.
- **Financial Inclusion:** Gives micro-entrepreneurs clean digital transaction histories in their preferred language (Tamil/English), laying a trustworthy foundation for formal micro-credit and business growth.
