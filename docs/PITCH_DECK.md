# VoiceLedger — Round 2 Pitch Deck Content

> **Format Note:** Selectable-text slide content ready for PDF export (≤ 30 pages, ≤ 10 MB). VoiceLedger is an unauthenticated local prototype built for small-business bookkeeping and invoicing.

---

## Slide 1: Title & Identity
- **Product:** VoiceLedger — *Speak. Record. Understand. Grow.*
- **Hackathon:** Scaler × Wispr Flow – India Runs on Voice (Round 2)
- **Theme:** Livelihoods and Small Business

---

## Slide 2: Problem & Solution
- **Problem:** Micro-merchants in India juggle handwritten notebooks for daily sales, cash expenses, and customer credit (*udhaar*). Traditional accounting apps require slow multi-screen typing while serving customers.
- **Solution:** A voice-first bookkeeping and invoicing assistant supporting **English (`en-IN`), Tamil (`ta-IN`), and Tanglish** via **Wispr Flow** dictation and browser speech recognition, with smart correction before saving.

---

## Slide 3: Target Users
- **Kirana & Provision Stores:** Frequent small-ticket sales, partial payments, and neighborhood *udhaar*.
- **Street Vendors & Tea Stalls:** Hands-busy merchants needing 5-second voice entries.
- **Local Service Providers:** Mechanics, tailors, and electricians issuing quick invoices and tracking dues.

---

## Slide 4: Addressable Market (With Credible Sources)
- **India MSME Base:** Over **63.05 million** unincorporated non-agricultural MSMEs (Ministry of MSME / NSS 73rd Round, >99% micro-enterprises) and **50+ million** Udyam / Udyam Assist registrations reported by the Ministry of MSME (2024).
- **Traditional Retail Footprint:** **12–13 million** kirana / neighborhood retail outlets across India (BCG / Retailers Association of India & Kearney retail reports).
- **Initial Beachhead:** Smartphone-enabled bilingual (Tamil + English) kirana and service merchants across Tamil Nadu.

---

## Slide 5: Complete Product Workflow
1. **Speak or Dictate:** Tap the large Dashboard mic button or focus the Wispr Flow transcript field.
2. **Smart Correction:** Phonetic & Tamil-English customer suggestions (`Ragon` → `Raghul`, `ராகுல்` → `Raghul`), quantity-safe parsing (`2 kg rice for 120 rupees` → `₹120`), and clarification for ambiguous inputs.
3. **Review & Confirm:** Every field is editable before saving; duplicate submissions and excessive repayments are blocked.
4. **Invoice & Share:** One-tap Tamil/English PDF invoice synced with ledger edits, shared via Web Share API or PDF download + WhatsApp chat fallback.

---

## Slide 6: Technical Architecture
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons, `jspdf` + `html2canvas` (native browser Tamil shaping).
- **Backend:** FastAPI, SQLAlchemy 2, Pydantic v2, deterministic bilingual parser + phonetic matcher, SQLite with safe schema migrations.
- **Deployment:** `docker compose up --build` (Nginx + FastAPI + persistent `voiceledger_data` volume), zero `.env` or paid API keys required.

---

## Slide 7: Third-Party Dependencies & Truthful Integrations
- **Wispr Flow:** External OS/keyboard dictation inserting text into a standard focused `<textarea>` (no invented private API).
- **Browser APIs:** `SpeechRecognition` (`en-IN`/`ta-IN`, `maxAlternatives=5`), `speechSynthesis`, Android Contact Picker (`navigator.contacts.select` for a single chosen contact), and Web Share API (`navigator.share` with PDF download + `wa.me` fallback).

---

## Slide 8: API / Model Costs & Availability Risks
- **₹0 Core Inference Cost:** Parsing, phonetic matching, ledger math, and PDF generation run locally without paid LLMs or WhatsApp Business API fees.
- **Risks & Mitigations:**
  - *Mixed-language ASR errors:* Mitigated via alternatives, phonetic suggestions, confirmed aliases, and mandatory review.
  - *Stale invoices after edits:* Mitigated via automatic backend invoice synchronization and voiding.
  - *Android localhost mic restrictions:* Documented `adb reverse` / HTTPS guidance for mobile browser testing.

---

## Slide 9: Go-To-Market & Livelihood Impact
- **GTM:** Pilot onboarding in local Tamil Nadu kirana associations + short Tamil video demos + zero-friction mobile web access.
- **Impact:** Saves 20–30 minutes of daily notebook tallying, prevents *udhaar* confusion by separating credit from cash sales, and builds clean digital records for micro-merchants.
