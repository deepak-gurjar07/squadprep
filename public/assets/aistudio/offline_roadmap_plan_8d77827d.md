# SquadPrep Offline Roadmap (Zero-Cloud Edition)

A practical, phased roadmap for building SquadPrep into a rock-solid, zero-cloud defence exam prep app (CDS, NDA, AFCAT, CAPF) that runs fast, protects student progress locally, and requires zero login or backend costs.

---

## Phase 1 — Zero-Cloud Cleanup & Copy Consistency
**Status:** ✅ Completed

- Removed leftover cloud-sync, sign-up, and `/login` prompts across Home, Result, Quiz, FAQ, ExamsHome, Privacy Policy, and Terms of Service.
- Standardized student-facing copy around local-first, privacy-friendly offline storage.

---

## Phase 2 — Offline Data Safety & Zero-Cloud Portability
**Status:** ✅ Completed

- **Persistent Storage & Quota Monitor:** Requests browser persistent storage (`navigator.storage.persist()`) and surfaces device storage usage and protection status in Profile and Offline Library.
- **Offline Image Pre-Caching:** Pre-caches question and explanation diagrams when syncing packs so visual questions work offline.
- **Smart Backup Nudges:** Tracks backup health across completed tests and shows a dismissible backup banner on Dashboard and Result pages when a backup is due.
- **Notification Bell Backup Alerts:** Automatically triggers a `backup_reminder` notification in the header bell when it is time to back up, with a 1-tap **Save Backup (.json)** action directly inside the dropdown.

---

## Phase 3 — Offline Study Loop & Learning Intelligence
**Status:** 🔜 Ready to Build (Step by Step: 3.1 → 3.2 → 3.3 → 3.4)

### 3.1 Mistakes → Recall Flashcards (Dual Mode: BYOK AI + External AI)
Recall requires atomic flashcards (`question`, `answer` with optional `Trap:`, `explanation`, `category`, `difficulty`) rather than raw MCQs. We will support **both** zero-key and 1-click AI workflows:
- **Path A — External AI (Always Free, Zero Key):**
  - 1-tap **"Copy Prompt + Mistakes"** button that bundles Recall's exact flashcard-generation prompt together with the selected mistakes JSON.
  - Built-in paste-back validator right beside it that checks the returned JSON and imports the cards straight into a chosen Recall deck.
- **Path B — Bring Your Own Key (BYOK, Optional Local AI):**
  - Lightweight local AI Settings panel (stored strictly in the user's browser with a 1-click **Clear Key** button and shared-device caution).
  - Supports browser-friendly CORS-enabled providers (**Google Gemini free tier**, **Groq**, **OpenRouter** / OpenAI-compatible endpoints) with zero backend server cost.
  - Automatically batches large mistake lists (15–20 questions per batch), shows a **preview & edit card list** before saving, and imports approved cards directly into Recall.
  - Built as a clean reusable local AI utility so future optional AI tools can plug into the same key.

### 3.2 Mistake & Speed Vault (Wrong, Skipped & Time-Consuming)
Powered by local attempt history (which already stores per-question `timeTaken` in seconds):
- **Three Primary Filter Tabs:**
  - **Wrong:** Questions answered incorrectly (with a badge/filter for repeatedly missed `2+` times).
  - **Skipped:** Questions left unattempted across tests.
  - **Time-Consuming:** Questions exceeding a chosen time threshold (`>60s`, `>90s`, `>120s`, or slower than exam pace)—including slow-but-correct questions.
- **Secondary Filters:** Filter by Exam, Subject, and Topic.
- **1-Click Actions:** Launch a **Practice Quiz** on any filtered set, or send the filtered set straight to the **3.1 Recall Converter**.

### 3.3 Dedicated Goals & Exam Countdown Page (`/goals`)
A dedicated command center page (keeping the main Dashboard uncluttered):
- **Exam Countdown Card:** Pick a primary target exam (**CDS, NDA, AFCAT, CAPF**) using upcoming cycle presets or a custom date, plus an optional secondary exam. Shows live days and weeks remaining.
- **Auto-Tracked Daily Targets:** Editable daily goals for **Questions Solved** and **Recall Cards Reviewed**, calculated live from local quiz attempts and Recall review logs (zero manual check-ins).
- **Consistency & Pacing:** 14/30-day goal completion calendar strip + realistic pace projection before exam day.
- **Personal Prep Checklist:** Lightweight custom study checklist saved locally and included in `.json` backups.
- **Dashboard Tie-in:** Slim 1-line summary bar on the Dashboard linking straight to `/goals`.

### 3.4 "Drill My Weakest Topics" + Historical Cutoff Predictor
- **Drill My Weakest Topics:**
  - Scans local attempt history for the active exam and ranks the bottom 3–5 topics by low accuracy and slow average time-per-question.
  - Shows why each topic is flagged (accuracy % + avg time/Q) and provides a 1-click **15 / 25 / 40-question targeted drill** pulled from downloaded offline packs.
- **Historical Cutoff Predictor:**
  - Applies real exam marking rules and sectional cutoffs (**CDS** 20% sectional per paper across IMA/INA/AFA/OTA; **NDA** Maths +2.5/-0.83 with 25% sectional + GAT +4/-1.33; **AFCAT** +3/-1; **CAPF** +2/-0.66).
  - Evaluates recent full-length / PYQ mock scores (or quick manual paper score entry) against the **last 5 cycles' official written cutoff bands** (*Below Cutoff / Borderline / Safe Zone* + exact marks gap), transparently labeled as a historical reference estimate.

---

## Phase 4 — App-Like Offline Experience & Polish
**Status:** 📋 Planned

- **Full PWA Offline Shell:** Installable home-screen web app with service-worker app-shell caching so SquadPrep launches cleanly with zero internet connection.
- **Bookmark Folder Practice + Personal Notes:** Practice any bookmark folder as a quiz and attach personal formula/trick notes to bookmarked questions.
- **Printable PDF / Revision Sheet Export:** Export mistakes, bookmarks, or full papers into clean print-ready worksheets with optional answer key at the end.
- **In-Quiz Rough Sheet / Scratchpad:** Slide-out calculation scratchpad during Maths & Reasoning tests.
