# SkillForge AI — Product Specification

> **Tagline:** Don't just study. Understand.

## 1. Product Vision & Target Audience

SkillForge AI is an AI-powered personalized learning platform that transforms static, uploaded study materials (PDFs, PowerPoint decks, Word documents) into structured, interactive, source-grounded learning workflows. Unlike generic AI chatbots that hallucinate answers without context or give away solutions prematurely, SkillForge AI anchors every explanation, Socratic dialogue, quiz question, weakness diagnostic, and spaced-repetition schedule to the learner's own material and measured comprehension.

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
      │    └── Document Chunk (overlapping text + 1536-d pgvector embedding + page_number)
      ├── Lesson & Learning Session (generated explanations, depth, study duration)
      ├── Tutor Session & Messages (Socratic turns, hint levels, misconceptions)
      ├── Quiz Set, Questions, Attempts & Responses (grounded MCQs + short answers)
      ├── Topic Mastery (real-time accuracy, mastery score, weakness classification)
      └── Revision Task (SM-2 spaced repetition schedule driven by recall quality)
```

No module maintains isolated or mocked metrics. Completing a lesson, verifying understanding with the Socratic tutor, or submitting a quiz immediately updates the shared topic mastery and revision schedule visible on the Dashboard and Analytics views.

---

## 3. Application Modules

### 3.1 Dashboard
- **Purpose:** Daily mission control showing real study continuity without visual clutter.
- **Data Shown (Zero Fabricated Metrics):**
  - Due & overdue revision tasks for today (`revision_tasks`).
  - Recent documents and active ingestion job progress (`documents`, `processing_jobs`).
  - Weak topics spotlight ranked by lowest `mastery_score` (`topic_mastery`).
  - Real study time & quiz accuracy summary (`learning_sessions`, `quiz_attempts`).
  - Empty states for new users that route directly to creating a Subject and uploading a first Document.

### 3.2 My Library
- **Purpose:** Organize study material by Subject and manage document ingestion lifecycle.
- **Capabilities:**
  - Create, edit, and delete Subjects (with color/icon metadata and syllabus target).
  - Drag-and-drop or file-picker upload for `.pdf`, `.pptx`, and `.docx` (validated client-side and server-side).
  - Live polling/status badges for processing jobs (`pending`, `processing` with step indicator, `completed`, `failed` with actionable error message and retry action).
  - Inspect extracted document structure (chapters, detected topics, page count) and safely delete documents (cascading chunks and storage objects).

### 3.3 Learning Studio
- **Purpose:** Deep, distraction-free study workspace pairing source material with adaptive AI explanations.
- **Capabilities:**
  - Split-pane layout: **PDF.js** viewer (loaded via short-lived signed URL) alongside structured AI lesson viewer (with topic selector sidebar).
  - Explanation depth switching (`beginner`, `intermediate`, `advanced` / `exam_focused`) persisted per lesson or preference.
  - Structured lesson blocks: Core Intuition, Key Principles, Worked Examples, Common Pitfalls, Summary Takeaways.
  - Inline clickable source citations (`[p. 12]`) that scroll/jump the PDF viewer directly to the cited page.
  - Active study session tracker logging real `duration_seconds`, student notes, and comprehension self-rating.

### 3.4 Socratic AI Tutor
- **Purpose:** Active dialogue that builds genuine reasoning rather than passive copy-pasting.
- **Capabilities:**
  - Start sessions scoped to a Subject, Document, or specific Topic in modes (`socratic`, `concept_check`, `exam_prep`).
  - Guided questioning: asks probing follow-up questions, evaluates the learner's reply, detects misconceptions, and withholds full direct answers until reasoning progresses or the student explicitly requests escalation.
  - Progressive Hint System (Levels 1–3: Nudge -> Structural Clue -> Guided Breakdown).
  - Persisted conversation threads (`tutor_sessions`, `tutor_messages`) with clickable document citations.

### 3.5 Adaptive Quiz Engine
- **Purpose:** Measure recall and conceptual application against source documents.
- **Capabilities:**
  - Configure quiz sets by Subject, Document, or Topic(s), difficulty (`easy`, `medium`, `hard`, `adaptive`), question count, and mix (`mcq`, `short_answer`, `mixed`).
  - Interactive quiz runner tracking response time and saving progress.
  - Deterministic grading for MCQs + structured AI rubric evaluation for short-answer responses (detecting partial credit and underlying misconceptions).
  - Post-attempt review showing correct answers, grounded explanations, and exact source page references.

### 3.6 Learning Analytics
- **Purpose:** Transparent evidence of progress over time derived strictly from recorded activity.
- **Capabilities:**
  - Overall mastery distribution across subjects and topics.
  - Time-series accuracy trends (`quiz_attempts` over selected window).
  - Study time breakdown by subject (`learning_sessions`).
  - AI usage & daily quota visibility (`ai_usage`) so learners understand resource limits cleanly.

### 3.7 Weakness Detection
- **Purpose:** Pinpoint exactly *what* the learner misunderstands and prescribe immediate remediation.
- **Capabilities:**
  - Automated classification of topics (`critical`, `moderate`, `none`) based on weighted recent quiz accuracy, difficulty, and repeated mistakes.
  - Displays recurring misconception tags identified from `quiz_responses` and `tutor_messages`.
  - Direct functional remediation actions per weak topic: "Re-explain in Studio", "Practice with Tutor", or "Take Targeted Remedial Quiz".

### 3.8 Smart Revision Planner
- **Purpose:** Ensure long-term retention through SM-2 spaced repetition.
- **Capabilities:**
  - Automated scheduling of `revision_tasks` upon lesson completion or weak quiz performance.
  - Categorized views: Overdue, Due Today, Upcoming Schedule.
  - Completion flow captures recall quality (`0–5` scale) or links directly to a quick verification quiz, computing the next `interval_days` and `ease_factor`.
  - Manual reschedule control (`PATCH /revision/{id}/reschedule`) allowing learners to shift dates around exam timelines without breaking interval tracking.

### 3.9 User Profile & Settings
- **Purpose:** Personalize pedagogy and manage account security.
- **Capabilities:**
  - Profile metadata (full name, learner category, timezone).
  - Learning preferences (default explanation depth, preferred quiz difficulty, daily study goal in minutes, tutor hint strictness).
  - Session management and sign-out via Supabase Auth.

---

## 4. Design System & Visual Direction

SkillForge AI uses a **dark-first, precision educational technology aesthetic** designed for multi-hour reading and focus without eye strain.

### 4.1 Color Tokens

| Role | Token | Hex / Value | Usage |
| :--- | :--- | :--- | :--- |
| Canvas Background | `--bg-canvas` | `#09090B` | Main viewport background |
| Primary Surface | `--bg-surface` | `#111115` | Cards, panels, sidebar, modals |
| Elevated Surface | `--bg-elevated` | `#18181B` | Inputs, hover states, nested blocks |
| Subtle Border | `--border-subtle` | `#27272A` | 1px card/divider borders |
| Strong Border | `--border-strong` | `#3F3F46` | Active inputs, focused cards |
| Primary Accent | `--accent-primary` | `#7C3AED` | Primary CTAs, active nav indicator, key focus rings |
| Primary Accent Hover | `--accent-primary-hover` | `#6D28D9` | Button hover states |
| Secondary Accent (Cyan) | `--accent-cyan` | `#06B6D4` | Source citations, active study timer, RAG badges |
| Secondary Accent (Blue) | `--accent-blue` | `#3B82F6` | Informational metrics, secondary chart series |
| Success / Mastered | `--status-success` | `#10B981` | Mastered topics, correct answers, completed jobs |
| Warning / Moderate | `--status-warning` | `#F59E0B` | Moderate weakness, due today, processing jobs |
| Critical / Error | `--status-danger` | `#F43F5E` | Critical weak topics, failed jobs, incorrect answers |
| Text Primary | `--text-primary` | `#FAFAFA` | Headings, primary content |
| Text Secondary | `--text-secondary` | `#A1A1AA` | Descriptions, metadata, axis labels |
| Text Muted | `--text-muted` | `#71717A` | Placeholders, disabled labels |

### 4.2 Typography & Layout Rules
- **Font Families:** `Inter` (UI, lesson prose, quiz prompts) + `JetBrains Mono` (source page tags, numeric KPIs with `tabular-nums`, timestamps).
- **Scale & Discipline:** Avoid oversized marketing hero headings inside app workspaces; page headers stay compact (`20px–24px` semibold), card padding stays tight (`16px–20px`), max 1px solid borders instead of heavy drop shadows or frosted glass blur.
- **Anti-Bloat Rules:**
  - Zero decorative buttons lacking live actions.
  - Zero fake sparklines or placeholder analytics data.
  - Subtle micro-transitions (`150ms ease-out`) only on interactive hover/expand states and skeleton loaders.
  - Consistent responsive breakpoints: collapsible sidebar drawer below `lg` (`1024px`), stacked panes in Learning Studio on narrow screens.
