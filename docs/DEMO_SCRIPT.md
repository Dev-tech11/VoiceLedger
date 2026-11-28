# VoiceLedger — YouTube Demo Script (3–4 Minutes)

## Scene 1: Voice-First Dashboard & Problem (0:00 – 0:35)
- **Visual:** Open `http://localhost:5173/` (desktop + Android mobile layout). Show the large circular microphone button and Wispr Flow text field right above the fold on the Dashboard.
- **Narration:** "Small Indian shopkeepers still track sales, petrol expenses, and customer udhaar on paper. VoiceLedger puts a large circular microphone and Wispr Flow dictation front-and-center so merchants can record and invoice in seconds."

## Scene 2: Live Voice, Smart Correction & Customer Aliases (0:35 – 1:25)
- **Visual:** Tap the circular microphone on the Dashboard (or enter `"Ragon 500 rupees credit"` when `Raghul` exists in Customer Ledger).
- **Action:** Tap **Process Transaction** -> show Review screen preserving `"Ragon"` while suggesting **Raghul** (phonetic/speech match). Select **Raghul**, check **"Remember 'Ragon' as a confirmed alias"**, tap **Confirm & Save**.
- **Narration:** "VoiceLedger never silently overwrites a customer name. It suggests Raghul phonetically and remembers the confirmed alias for next time."

## Scene 3: Quantity vs. Currency, Partial Payment & Invoice (1:25 – 2:30)
- **Visual:** Process `"Ravi bought 2 kg rice for 120 rupees."` -> show parser extracting `₹120` (not `2 kg`) as a Cash Sale to Ravi.
- **Visual:** Process `"Make invoice for Ravi sold goods 1000 rupees, paid 400 cash."` -> Review shows Partial Payment (`Total ₹1000`, `Cash ₹400`, `Credit ₹600`). Save -> click **Generate Invoice** -> preview Tamil/English PDF, show **Download PDF** & **Share / WhatsApp PDF** (with phone confirmation).

## Scene 4: Financial Integrity, Transaction Correction & Voice Q&A (2:30 – 3:20)
- **Visual:** Edit the partial-payment sale in **Transaction History** (e.g., Paid ₹700 instead of ₹400) -> open **Invoices** to show the invoice automatically updated to `Received ₹700, Due ₹500`.
- **Visual:** Ask `"ரவி எவ்வளவு கடன் வாங்கியிருக்கிறார்?"` on Dashboard -> show real SQLite bilingual answer and click **Speak Answer**.

## Scene 5: Docker Compose & Closing (3:20 – 3:45)
- **Narration:** "Runs locally with `docker compose up --build`, SQLite persistence, and zero paid APIs. VoiceLedger — Speak. Record. Understand. Grow."
