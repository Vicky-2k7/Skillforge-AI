# SkillForge AI — Product Specification

> **Tagline:** Don't just study. Understand.

**Current status (2026-12-17):** Frontend, FastAPI backend, worker, migrations, and connected-mode screens are present. Live authentication, database/storage, and AI workflows are not verified in this checkout. See [?4.3](#43-prototype-and-backend-availability) and [`COMPLETION_TRACKER.md`](COMPLETION_TRACKER.md).

## 1. Product Vision & Target Audience

SkillForge AI is an AI-powered personalized learning platform that transforms static, uploaded study materials (PDFs, PowerPoint decks, Word documents) into structured, interactive, source-grounded learning workflows. Unlike generic AI chatbots that hallucinate answers without context or give away solutions prematurely, SkillForge AI anchors every explanation, Socratic dialogue, quiz question, weakness diagnostic, and spaced-repetition schedule to the learner's own material and measured comprehension.

The long-term vision is an **Intelligent Learning Workspace**: "Upload your learning material. SkillForge transforms it into an organized knowledge system that helps you understand, practise and retain what you learn." One processed document powers summaries, concepts, glossary, formulas, concept maps, study guides, flashcards, quizzes, tutoring, search and revision without reprocessing the file for every tool (see [`DOCUMENT_INTELLIGENCE.md`](DOCUMENT_INTELLIGENCE.md)).

### Target Personas

| Persona | Primary Needs | Key Modules Used |
| :--- | :--- | :--- |
| **School Students** | Clear step-by-step explanations at accessible difficulty, guided hints without answer spoilers | Learning Studio, Socratic AI Tutor, Adaptive Quiz Engine |
| **College Students** | Turning dense lecture slides (PPTX) and textbook chapters (PDF) into structured topics and exam prep | My Library, Learning Studio, Weakness Detection |
| **Competitive Exam Candidates** | High-rigor adaptive quizzes, misconception analysis, systematic spaced repetition across large syllabi | Adaptive Quiz Engine, Learning Analytics, Smart Revision Planner |
| **Independent Learners** | Self-paced topic progression, bookmarking understanding, tracking time and mastery consistently | Dashboard, Learning Studio, Smart Revision Planner |
| **Professionals Learning New Subjects** | Fast synthesis of technical docs/manuals into concise concepts, verifiable recall checks | My Library, Learning Studio, Adaptive Quiz Engine |

---

## 2. Core Product Capabilities & Shared Data Graph

All nine application modules operate on one unified relational and semantic data graph:

```text
Profile & Learning Preferences
 └── Subject (e.g., "Organic Chemistry", "Distributed Systems")
      ├── Document (PDF / PPTX / DOCX in private storage)
      │    ├── Chapter (detected structural sections + page ranges)
      │    │    └── Topic (atomic learnable concepts)
      │    ├── Document Chunk (overlapping text + 1536-d pgvector embedding + page_number)
      │    └── Document Insights (summaries, keywords, glossary, formulas, tables, concept edges, gaps)
      ├── Lesson & Learning Session (generated explanations, depth, study duration)
      ├── Study Guide & Flashcards (generated or user-edited, linked to source pages)
      ├── Tutor Session & Messages (Socratic turns, hint levels, misconceptions)
      ├── Quiz Set, Questions, Attempts & Responses (grounded MCQs + short answers)
      ├── Topic Mastery (real-time accuracy, mastery score, weakness classification)
      └── Revision Task (SM-2 spaced repetition schedule driven by recall quality)
```

No module maintains isolated or mocked metrics. Once the backend exists, completing a lesson, verifying understanding with the Socratic tutor, or submitting a quiz will immediately update the shared topic mastery and revision schedule visible on the Dashboard and Analytics views. In the Phase 1 frontend, only device-local records exist (subjects, document metadata, notes, flashcards, revision tasks, quiz setups, preferences); they are never shown as server data.

### 2.1 Document Intelligence

Document intelligence is a connected set of fourteen tools inside Learning Studio, not fourteen unrelated dashboard cards:

- **Understand:** Smart summary, concept map, study guide, exam preparation
- **Extract:** Keywords & concepts, smart glossary, formulas & equations, tables & comparisons
- **Practise:** Flashcards, practice questions, knowledge gaps
- **Ask:** Ask your PDF, compare documents, explain this passage

One processing pipeline (validation → extraction/OCR → chapters/topics → chunking → keyword extraction → embeddings → structured insights) feeds all tools. Every output keeps document, page and chunk references where available. `Ask your PDF` answers only from retrieved chunks and refuses when nothing supports an answer. Knowledge gaps come from measured concept coverage, never from unverified guesses. Exam preparation never predicts real examination questions. Full design: [`DOCUMENT_INTELLIGENCE.md`](DOCUMENT_INTELLIGENCE.md).

---

## 3. Application Modules

### 3.1 Dashboard — Learning Command Center
- **Purpose:** Daily command center built from real records, with a compact, dense composition.
- **Phase 1 behaviour:** Real local counts for documents, subjects, study notes, quiz setups, and revisions due. Recent documents link straight to Learning Studio. Recommendations are derived from actual local state. Revision queue reads local tasks and lets due tasks be completed. A separate onboarding block appears for an empty workspace. Assessed topics, mastery and study time stay `—` with written reasons.
- **Backend target:** Due/overdue review tasks, ingestion progress, weak-topic spotlight, real study time and quiz accuracy.

### 3.2 My Library — Document and Knowledge Library
- **Purpose:** Dense document-management workspace organized by Subject.
- **Phase 1 behaviour:** Create, edit and delete local subjects (name, description, accent, duplicate check). Search, filter (subject, upload status) and sort documents. Real picker and drag-and-drop validation for `.pdf`, `.pptx`, `.docx` (extension, MIME, empty, 25 MB). A document inspector separates **Selected locally → Validated locally → Uploaded to backend → Processing completed**; local records always read "Validated locally" and "Not uploaded". Removing a document removes its local notes and flashcards.
- **Backend target:** Private storage upload, server-side magic-byte validation, processing jobs with progress and retry, cascading delete.

### 3.3 Learning Studio — Document Analysis and Study Workspace
- **Purpose:** Editorial three-panel workspace pairing a source document with document-intelligence tools.
- **Phase 1 behaviour:** Left panel holds source selection, chapter/topic placeholder and the 14-tool registry. Centre panel shows the active tool with real controls and honest dependency states. Right panel holds selected-source context, per-document study notes (same draft as the Study guide tool) and extracted-knowledge counts. Panels collapse on desktop; mobile uses a scrolling tool strip. Document and tool are stored in the URL (`?doc=&tool=`). Working locally: notes/study guide, manual flashcards (create, reveal, edit, delete). Backend-only results are disabled or honest and never simulated.
- **Backend target:** PDF.js viewer via signed URL, extracted chapter/topic navigation, generated lessons, clickable citations, study-session tracking.

### 3.4 Socratic AI Tutor — Guided Learning Environment
- **Purpose:** Focused conversational learning space with session context.
- **Phase 1 behaviour:** Socratic, Concept check and Exam prep modes change the workspace and stay for the browser session (`sessionStorage`), along with source document and topic. A context rail shows mode, subject, source, topic, guidance style and learning-progression stages. Empty prompts keep Send disabled; submit states "No message was sent", keeps the draft, and shows no sample answer.
- **Backend target:** Socratic dialogue state machine, misconception detection, progressive hints (1–3), persisted sessions, clickable citations.

### 3.5 Adaptive Quizzes — Assessment Workspace
- **Purpose:** Assessment-first interface that separates configuration from generated quizzes.
- **Phase 1 behaviour:** Builder covers subject scope, difficulty, format, question count (1–50), source-reference and explanation settings. Saved setups persist locally with a "Not generated" badge; "Generate questions" is disabled with a reason. "Attempt history" stays at 0 attempts and explains that a setup is not a quiz.
- **Backend target:** Topic-level scope, grounded question generation, interactive runner, deterministic MCQ grading, short-answer rubric, atomic submission, post-attempt review with source pages.

### 3.6 Learning Analytics — Learning Performance
- **Purpose:** Transparent evidence of progress derived strictly from recorded activity.
- **Phase 1 behaviour:** 7/30/90-day window tabs change the visible copy and counts. Local totals show documents, notes, revision tasks and quiz setups. Subject coverage shows real notes coverage. Accuracy, study time, trend chart and graded attempts stay in honest empty states; no estimates are drawn.
- **Backend target:** Mastery distribution, accuracy trends, study time by subject, AI usage and quota visibility.

### 3.7 Weakness Detection — Knowledge Diagnostics
- **Purpose:** Pinpoint what the learner misunderstands and prescribe the next action.
- **Phase 1 behaviour:** Severity distribution (Critical/Moderate/On track) and assessed-topic count show 0 with thresholds. All/Critical/Moderate filters change the list title, count label and empty text. A diagnostic rail explains how a gap is confirmed. Links open Studio, Tutor, Quiz and Analytics.
- **Backend target:** Mastery-based classification, misconception tags, direct remediation actions per weak topic.

### 3.8 Revision Planner — Recall and Revision Management
- **Purpose:** Calendar and task-management workspace for review.
- **Phase 1 behaviour:** Stat strip (due today, overdue, upcoming, completed), list with live filter tabs, manual create, complete, reschedule and delete with confirmations. Calendar shows tasks on their day; day clicks open the create dialog pre-filled; month navigation and Today work. Labels state manual scheduling; automatic spaced review is explicitly not active. Dashboard counts read the same tasks.
- **Backend target:** Automated SM-2 scheduling, recall-quality capture (0–5), interval updates, reschedule API.

### 3.9 Profile & Settings — Personalization and Preferences
- **Purpose:** Compact configuration with a section index.
- **Phase 1 behaviour:** Section index scrolls to profile, learning preferences, tutor guidance and local-storage notes. Full name, learner category, IANA timezone, default depth, preferred quiz difficulty, daily goal (5–720 minutes) and guidance style validate and save in this browser. Saved values reload, show a saved badge and drive Studio depth and Quiz difficulty defaults.
- **Backend target:** Account profile and preference sync across devices, session management and sign-out via Supabase Auth.

---

## 4. Design System & Visual Direction — "Midnight Teal"

SkillForge AI uses a **dark-first, precision learning-workspace aesthetic** designed for multi-hour reading and focus without eye strain. It takes information density and hierarchy discipline from premium tools (Linear, Notion, Raycast) while keeping its own Midnight Teal identity. Each module has its own composition instead of repeating one card grid.

### 4.1 Color Tokens

| Role | Token | Hex / Value | Usage |
| :--- | :--- | :--- | :--- |
| Canvas background | `--bg-canvas` | `#0B1220` | Main viewport background |
| Secondary background | `--bg-surface` | `#0F1928` | Panels, sidebar, modals |
| Surface | `--bg-elevated` | `#111C2E` | Inputs, hover states, nested blocks |
| Elevated surface | `--bg-raised` | `#172438` | Active rows, raised controls |
| Subtle border | `--border-subtle` | `#26364A` | 1px panel and divider borders |
| Strong border | `--border-strong` | `#3A4D64` | Hover borders, scrollbar thumb |
| Primary teal | `--accent-primary` | `#2DD4BF` | Primary CTAs, active nav indicator, focus rings |
| Primary teal hover | `--accent-primary-hover` | `#55E6C1` | Button hover states |
| Mint accent | `--accent-teal` | `#55E6C1` | Citations, positive progress, selected markers |
| Success / mastered | `--status-success` | `#55C99A` | Mastered topics, correct answers, completed jobs |
| Warning / moderate | `--status-warning` | `#F4B860` | Moderate weakness, due today, not-uploaded badges |
| Critical / error | `--status-danger` | `#F87171` | Critical weak topics, failed jobs, incorrect answers |
| Text primary | `--text-primary` | `#F1F5F9` | Headings, primary content |
| Text secondary | `--text-secondary` | `#94A3B8` | Descriptions, metadata, axis labels |
| Text muted | `--text-muted` | `#7C8A9E` | Placeholders, labels (lifted for 4.5:1 contrast) |

All tokens live in `frontend/src/styles/globals.css` and map to the Tailwind palette in `frontend/tailwind.config.ts`.

### 4.2 Typography & Layout Rules
- **Font families:** `Manrope` (headings), `Inter` (UI, prose, prompts), `JetBrains Mono` (metadata labels, numeric KPIs with `tabular-nums`, timestamps).
- **Density and discipline:** Compact page headers (19–20px bold), small panels with 12–16px padding, one-pixel borders, 0.6–0.85rem radii, no decorative gradients or glass blur. Useful information appears in the first viewport instead of a large hero.
- **Module compositions:** Dashboard = command center (metric strip, recent documents, recommendations, queue); Library = dense document manager with subject rail and inspector; Studio = editorial three-panel workspace; Tutor = focused conversation with context rail; Quizzes = builder plus saved-setup workspace; Analytics = KPI strip plus chart and breakdown panels; Weaknesses = diagnostic queue with distribution; Revision = stat strip, list/calendar; Settings = section index plus compact panels.
- **Anti-bloat rules:**
  - Zero decorative buttons lacking live actions.
  - Zero fake sparklines, mastery scores, or placeholder analytics data.
  - Every backend-only action is disabled with a written reason or states that nothing was sent.
  - Subtle micro-transitions (150ms ease-out and a small page-mount rise) only; reduced-motion is respected.
  - Responsive breakpoints: sidebar drawer below `lg` (1024px), single-column stacks and a scrolling tool strip on mobile; no horizontal page overflow at 390px.

### 4.3 Prototype and backend availability

The current build includes the React + TypeScript + Vite frontend, FastAPI backend, document worker, and PDF.js reader. The local mode remains available without credentials; connected routes require configured Supabase, database, Storage, and AI services.

| Availability | What it covers |
| :--- | :--- |
| **Implemented and working now** | All nine module layouts, navigation, forms and validation; subject create/edit/delete; local document selection, validation and metadata; document search/filter/sort and inspector; study notes/study guide; manual flashcards; revision scheduling/calendar/completion/reschedule/delete; saved quiz setups and settings; Dashboard counts and recommendations; Tutor mode/session context; filter and window controls in Analytics and Weaknesses; all fourteen intelligence-tool interfaces. |
| **Implemented locally only (browser)** | `localStorage` keys under `skillforge.local.v1` (subjects, document metadata, study notes, flashcards, revision tasks, quiz drafts, preferences) and `sessionStorage` (`skillforge.session.tutor`). No file bytes, passwords or tokens are stored. Data is lost when site data is cleared. |
| **Implemented in code; external verification pending** | Auth integration, persistent storage APIs, upload/processing, extraction/OCR, embeddings, AI generation, retrieval, passage explanation, comparison, practice, gaps, tutoring, grading, mastery, analytics, spaced review, weakness detection. |
| **Not verified against live services** | Service connectivity, production migrations, account isolation, real AI output, and complete end-to-end behavior. |
