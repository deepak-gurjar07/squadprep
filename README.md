# SquadPrep — Open-Source, Offline-First Defence Exam Practice

**SquadPrep** is an open-source, local-first Progressive Web App (PWA) for **CDS, NDA, AFCAT, and CAPF** exam preparation. It runs 100% in the browser with **zero cloud accounts, zero backend servers, and zero tracking**—all question banks, exam attempts, analytics, bookmarks, and spaced-repetition flashcards live locally on your device.

---

## Key Features

- **100% Offline Exam Engine:** Practice Previous Year Questions (PYQs), full-length timed mock papers, and custom topic drills completely offline via **IndexedDB (Dexie.js)** and Service Worker caching.
- **Official Exam Scoring & Timing:** Authentic negative marking schemes, per-section timers, tab-switch/proctor awareness, and KaTeX math rendering for **CDS, NDA (Mathematics & GAT Parts A/B), AFCAT, and CAPF**.
- **Versioned GitHub Question Sync:** Pulls chunked exam/subject/paper JSON packs from a versioned `manifest.json` (bundled locally or synced from any configured GitHub repository fork).
- **Local Progress, Analytics & FSRS Recall:** Track accuracy, weak topics, pacing, streaks, bookmarks, and spaced-repetition review decks locally—with **Smart-Merge `.json` Export & Import** to back up or transfer your progress across devices.
- **Built-In PR-Ready Question Editor:** Create or edit questions locally in your browser and export schema-validated JSON blocks ready to submit via GitHub Pull Request.

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, Recharts, KaTeX
- **Local Storage & Sync:** Dexie.js (IndexedDB), `vite-plugin-pwa` (Workbox offline caching)
- **Validation & CI:** Zod / JSON Schema (`schema/question.schema.json`) + GitHub Actions

---

## Getting Started (Run Locally)

### Prerequisites
- **Node.js** 18+ (or **Bun**)
- **npm** / **pnpm** / **bun**

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/<your-username>/<your-repo>.git
   cd <your-repo>
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Start the development server:**
   ```bash
   npm run dev
   ```

Open `http://localhost:3000` (or the port printed in your terminal) in your browser. **No `.env` file or API keys are required.**

---

## How to Use SquadPrep

### 1. Sync Question Packs for Offline Use

* Open **Offline Library** (`/offline-exams`) from the top navigation bar.
* Click **Sync All Packs** (or sync individual exam/subject packs) to download the static JSON question bank into your browser's local IndexedDB.
* Once synced, you can disconnect from the internet or install SquadPrep as a **PWA** (`Install App` in the navbar/browser address bar) and practice anywhere.
* *Optional:* You can point **Offline Library** to a custom GitHub repository's `manifest.json` URL to pull updates from a community fork.

### 2. Practice PYQs, Mocks & Topic Drills

* Go to **Select Exam** (`/exams`) and choose **CDS, NDA, AFCAT, or CAPF**.
* Practice by **Year-Wise PYQ Papers**, **Subject/Topic-Wise Drills**, or **Full-Length Mock Tests** in timed or untimed mode.
* Review detailed explanations, bookmark tricky questions, and send missed questions straight to **Recall** (`/recall`) for spaced-repetition revision.

### 3. Back Up & Restore Your Data (`.json`)

Because SquadPrep has no cloud database, all history, bookmarks, streaks, and custom drafts are stored in your browser:

* Open **Offline Library** (`/offline-exams`) or **Dashboard** (`/dashboard`) and click **Export Backup (`.json`)** to save a full snapshot of your progress.
* On another browser or device, click **Import Backup (`.json`)** to smart-merge your attempts, bookmarks, and recall cards without overwriting newer progress.

---

## Contributing Questions (Pull Requests)

Community contributions of new PYQs, mock questions, and explanation fixes are welcome!

1. Open **Contribute / Question Editor** (`/offline-exams` -> **Question Editor**) inside the running app.
2. Fill in the exam, subject, topic, subtopic, difficulty, question stem, options, correct answer index (`0–3`), and explanation (supports Markdown and `$LaTeX$`).
3. Save the draft locally to test it immediately in your browser, then click **Export PR-Ready JSON**.
4. Fork this repository, add the JSON object(s) to the corresponding pack file under `public/pyq-static/`, and validate locally before opening a Pull Request:
   ```bash
   npm run validate:packs
   ```

*(GitHub Actions automatically runs `npm run validate:packs` against `schema/question.schema.json` on every PR. See [CONTRIBUTING.md](CONTRIBUTING.md) for full guidelines and schema details.)*

---

## Project Structure

```text
├── public/
│   └── pyq-static/          # Versioned manifest.json + chunked exam/subject/paper JSON packs
├── schema/
│   └── question.schema.json # JSON Schema for validating question packs & PRs
├── scripts/                 # Pack validation & static build utilities
├── src/
│   ├── components/          # Quiz console, KaTeX renderer, analytics charts, UI primitives
│   ├── context/             # Local profile, attempt history, streak, and exam state providers
│   ├── data/                # Exam blueprints, negative marking rules, formula sheets
│   ├── lib/
│   │   ├── offline/         # Dexie.js database, GitHub manifest sync, smart-merge JSON backup
│   │   └── recall/          # FSRS spaced-repetition scheduler & local store
│   └── pages/               # Home, Exams, Quiz, Result, Solutions, Dashboard, Offline Library, Recall
└── .github/workflows/       # Automated PR JSON schema & build verification
```

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start local Vite dev server |
| `npm run build` | Build production PWA bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run validate:packs` | Validate all question JSON packs and `manifest.json` hashes |
| `npm test` | Run Vitest unit tests |

---

## License

Open-source under the MIT License.
