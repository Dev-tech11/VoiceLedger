# VoiceLedger — YouTube Demo Script (3–4 Minutes)

## Scene 1: Problem & Opening (0:00 – 0:30)
- **Visual:** Show `Dashboard` on mobile viewport (or desktop + phone side-by-side) with `VoiceLedger` branding.
- **Narration:** "Small kirana shopkeepers and street vendors in India still track daily sales, petrol expenses, and customer credit in handwritten notebooks because typing into accounting apps while serving customers is too slow. VoiceLedger solves this with Wispr Flow voice-first bookkeeping in Tamil and English."

## Scene 2: Clean Empty State & Wispr Flow Sale Entry (0:30 – 1:15)
- **Visual:** Open **Voice Assistant**, tap **Focus Input Box**, activate **Wispr Flow**, and dictate: `"Today sales 2000 rupees."`
- **Action:** Tap **Interpret Transcript** -> show **Transaction Review** screen -> tap **Confirm & Save** -> show **Transaction Saved** confirmation.
- **Narration:** "Wispr Flow inserts the transcript straight into our multiline field. VoiceLedger parses the type, amount, and date transparently, and always lets the shopkeeper review before saving."

## Scene 3: Tanglish Expense & Tamil Customer Credit (1:15 – 2:10)
- **Visual:** Dictate `"Innaiku 500 rupees petrol expense."` -> Confirm & Save.
- **Visual:** Dictate `"ரவி 500 ரூபாய் கடன் வாங்கினார்."` -> show Tamil Unicode parsing (`Customer: ரவி`, `Type: Credit Given`) -> Confirm & Save.
- **Visual:** Dictate `"Ravi paid back 200 rupees."` (or `"ரவி 200 ரூபாய் திருப்பி கொடுத்தார்."`) -> Confirm & Save.
- **Narration:** "Notice on the Dashboard that ₹500 customer credit is tracked as Outstanding Credit—never confused with cash sales—and the ₹200 repayment increases cash received while reducing Ravi's balance to ₹300."

## Scene 4: Voice-Based Business Answers & Error Correction (2:10 – 3:00)
- **Visual:** Ask `"How much did I earn today?"` and `"ரவி எவ்வளவு கடன் வாங்கியிருக்கிறார்?"` -> show live database-backed bilingual English + Tamil answer and click **Speak Answer**.
- **Visual:** Open **Transaction History**, click **Edit** on an entry, fix an amount, save, and refresh the browser to prove SQLite persistence.

## Scene 5: Reports, Demo Isolation & Closing (3:00 – 3:30)
- **Visual:** Show **Reports** daily trend chart and **Customer Credit Ledger**.
- **Narration:** "VoiceLedger runs with zero paid AI APIs via Docker Compose and SQLite. Speak. Record. Understand. Grow."
