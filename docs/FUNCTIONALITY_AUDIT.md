# SkillForge AI — Functionality Audit

**Baseline:** This audit began as a Phase 1 local-mode review. Backend routes and connected-mode pages have since been added; this document does not claim to cover the live connected experience. The current route/control inventory and remaining gaps are in [`COMPLETION_TRACKER.md`](COMPLETION_TRACKER.md).
**Scope:** every interactive control in all nine modules, the authentication screens and the shared shell — including the new document-intelligence workspace added in this revision.
**Method:** source review of every page and shared component; automated interaction tests in `frontend/tests/unit/`; a scripted headless Edge run against the production build (`vite preview`); and a visual review of 1440 × 900 and 390 × 844 screenshots.

The classifications below describe the local-mode interaction audit only. A continuation browser review rendered 13 routes at 442px and 1440px with no horizontal overflow, and inventoried 256 control instances per viewport; every control has not been behavior-tested.

---

## 1. Classification legend

| Code | Meaning |
| :-- | :-- |
| **A** | Fully functional. Performs its whole advertised action and produces the expected result. |
| **B** | Partially functional. Works, but an expected part of the behaviour is missing. |
| **C** | Frontend-only. Performs a real local action. Its full purpose needs a backend later. Data lives in this browser only. |
| **D** | Backend-dependent. Cannot work until a server, database, file store, or AI service exists. It is disabled with a written reason, or it is honest about not sending. |
| **E** | Broken or misleading. Looks functional, does nothing, or implies functionality that does not exist. |

**There are no category B or E controls in the current build.** Every control either works locally or is disabled or honest about its dependency.

---

## 2. Browser-local storage

`frontend/src/services/localWorkspace.ts` holds device-local data. `frontend/src/hooks/useWorkspaceStore.ts` exposes it through the existing TanStack Query cache. No second state library was added.

| Key | Contents |
| :-- | :-- |
| `skillforge.local.v1.subjects` | Subject name, description, accent colour, created date |
| `skillforge.local.v1.documents` | File name, type, size, parent subject, added date, last-opened time (only when opened in Studio). **No file bytes.** |
| `skillforge.local.v1.studyNotes` | Editable study notes / study guide per document |
| `skillforge.local.v1.flashcards` | Question-and-answer cards tied to a document |
| `skillforge.local.v1.revisionTasks` | Title, date, status, reschedule count |
| `skillforge.local.v1.quizDrafts` | Difficulty, format, question count, subject scope, source-reference and explanation settings |
| `skillforge.local.v1.preferences` | Profile and learning preferences |

`sessionStorage` key `skillforge.session.tutor` holds the Tutor mode, source document and topic for the current browser tab only.

Every screen that reads or writes this data says "on this device" or "in this browser". Nothing is presented as an account, a server save, or a database record. No sensitive data is stored: file contents, passwords, and tokens are never written. Clearing site data removes all of it.

---

## 3. Control inventory

Counts below use the seeded test workspace (3 subjects, 5 documents, 2 study notes, 4 revision tasks including 2 due or overdue, 2 quiz setups, 2 flashcards). Repeated row controls grow with the number of rows. Responsive duplicates of the same control (for example the mobile tool strip) are counted once.

### 3.1 Shared shell (15 controls)

| Control | Current behaviour | Class | Status |
| :-- | :-- | :-- | :-- |
| 9 sidebar module links | Route to the correct page with active state; My Library shows the document count; Revision Planner shows the due/overdue count | A | Counts are real local values |
| "Sign in or create account" link | Opens `/login` | A | — |
| Top bar "Revisions" link | Opens `/revision` | A | — |
| Top bar "My Library" link | Opens `/library` | A | — |
| Mobile menu button | Opens the drawer and locks page scroll | A | — |
| Drawer close button, backdrop, Escape | Close the drawer | A | — |
| "Local data" / "Local workspace" indicators | State that records live in this browser | A | Informational |

### 3.2 Dashboard — Learning Command Center (29 controls)

| Control group | Current behaviour | Class | Status |
| :-- | :-- | :-- | :-- |
| "Open Studio", "Add material" | Open `/studio` and `/library` | A | Replaces the old oversized hero |
| Metric strip (8 tiles) | Documents, subjects, notes, quiz setups and revisions due read real local data. Assessed topics, mastery and study time stay `—` with written reasons | C / D | No estimated numbers |
| "Continue learning" rows | Recent documents with subject, notes state and last opened; "Open" deep-links to `/studio?doc=<id>` | C | Added |
| "Recommended from your data" | Builds up to three next steps from real local state (missing subject, missing document, documents without notes, due tasks, no quiz setup) | C | Added |
| Subjects panel | Real subject list with document count and notes-coverage bar; "Manage subjects" and "Open" links | C | Added |
| Revision queue | Reads local tasks; due/overdue tasks can be completed from the queue | C | Added |
| Knowledge gaps panel | Honest empty state; "View topics" opens `/weaknesses` | A | — |
| Analysis tools grid | Six shortcuts open `/studio?doc=<id>&tool=<id>` | A | Added |
| Onboarding (empty workspace only) | Four steps with links: create subject, add material, open in Studio, schedule revision | A | Replaces the old static hero for new users |

### 3.3 My Library — Document and Knowledge Library (47 controls)

| Control group | Current behaviour | Class | Status |
| :-- | :-- | :-- | :-- |
| "New subject" (header, empty state) | Open the create dialog | C | Works |
| Subject list (3 per subject) | Name button filters documents; edit opens the prefilled dialog; delete opens a confirm dialog | C | Filter and edit are new |
| Subject form (name, description, accent, Cancel, Save subject / Save changes) | Validates (required, max length, 6-digit hex, unique name), then creates or updates locally | C | Edit added; was misleading in the first prototype |
| Delete-subject confirm / cancel | Removes the subject; documents stay and lose the subject | C | Works |
| Document toolbar (search, subject filter, upload-status filter, sort, Clear) | Filter and sort the document list. Uploaded and Processed filters show an honest empty explanation because nothing is uploaded | A | Added |
| Document row (Inspect, Study, Remove) | Inspect selects the row for the inspector; Study opens `/studio?doc=<id>`; Remove opens a confirm dialog | C | Added; records last-opened time when opened in Studio |
| Status badges | Every local record shows "Validated locally" and "Not uploaded" | C | Accurate |
| Upload panel (subject select, Choose File, file input, drag-and-drop, clear file) | Subject select chooses the destination; picker and drop validate extension, MIME type, empty file and 25 MB limit; duplicate name + size in the same subject is refused | C | Works |
| Inspector | Shows metadata, notes/card-free pipeline: Selected locally ✓, Validated locally ✓, Uploaded to backend (waiting), Processing completed (waiting); "Open in Learning Studio" | C / D | Added; states no page preview is possible because bytes are not stored |
| Remove-document confirm / cancel | Deletes the local record plus its notes and flashcards; original file untouched | C | Works |

### 3.4 Learning Studio — Document Analysis and Study Workspace (76 controls)

| Control group | Current behaviour | Class | Status |
| :-- | :-- | :-- | :-- |
| Explanation depth tabs (4) | Change the workspace depth; starts from saved preferences | A | — |
| Panel toggle buttons (2) | Collapse or expand the navigation and context panels on desktop | A | Added |
| Source document select + document list (5) | Select a saved document; reflected in the header, context panel and tool inputs; records last-opened time | C | — |
| "Browse My Library" (empty only) | Opens `/library` | A | — |
| Chapters & topics panel | States that chapters are not extracted yet and that no page preview exists | D | Honest |
| Intelligence tools navigation (14) | Switch the active tool through `?tool=`; each tool shows its own group, description, availability pill and footer dependency | A / C / D | Added |
| Tool panels (see below) | 47 controls across 14 tools; all update visible state; backend-only actions are disabled with reasons or keep the draft | A / C / D | Added |
| Study notes (textarea + Save note) | Per-document note, saved in this browser; text is the same as the Study guide tool draft | C | Works |
| Extracted knowledge panel | Shows what exists: keywords, glossary and formulas say "None yet"; flashcards shows the real saved count | C / D | Honest |
| "Manage in My Library" | Opens `/library` | A | — |

**The 14 intelligence tools**

| Tool | What works now | Class |
| :-- | :-- | :-- |
| Smart summary | Format tabs, scope select and takeaways checkbox change the planned-output line; "Generate summary" disabled with reason | C / D |
| Keywords & concepts | Search and order controls; honest empty state | C / D |
| Smart glossary | Search and definition-style tabs; honest empty state | C / D |
| Formulas & equations | Group-by select and search; honest empty state | C / D |
| Concept map | Focus select changes the description of the future map; no decorative diagram | C / D |
| Tables & comparisons | Search control; honest empty state | C / D |
| Study guide | Editable per-document guide draft saved locally; "Generate study guide" disabled; "Save guide" mirrors "Save note" | C / D |
| Flashcards | Manual create, show/hide answer, edit, delete, saved per document; "Generate from document" disabled | C / D |
| Practice questions | Format, difficulty and count controls update the planned set; "Generate practice questions" disabled | C / D |
| Ask your PDF | Question draft is checked locally; "Ask document" states nothing was sent and keeps the draft | A / D |
| Compare documents | Two document pickers and swap; "Compare documents" disabled; asks for a second document when only one exists | C / D |
| Exam preparation | Four links open the related tools; "Build exam pack" disabled; states it never predicts exam questions | A / D |
| Explain this passage | Passage textarea and style select; "Explain passage" states nothing was generated and keeps the passage; source reference shown | A / D |
| Knowledge gaps | Honest empty state; explains measured coverage vs AI guesses | D |

### 3.5 Socratic AI Tutor — Guided Learning Environment (10 controls)

| Control | Current behaviour | Class | Status |
| :-- | :-- | :-- | :-- |
| Socratic / Concept check / Exam prep tabs (3) | Change the mode and its summary; the mode is kept in `sessionStorage` so it survives moving between modules in the same tab | A | Session persistence added |
| Source document select | Picks a saved document as context; subject shown in the context rail | C | Added |
| Topic field | Free-text topic for the current session, kept in `sessionStorage` | A | Added |
| Prompt field | Required, 2–2000 characters, live counter | A | — |
| Prompt submit / "Send prompt" | Disabled until text exists. Submit shows "No message was sent…" and keeps the draft. No reply is simulated | D | Honest |
| "Clear draft" | Clears the field and the notice | A | — |
| "Add study material" (empty only) | Opens `/library` | A | — |
| Context rail (mode, subject, source, topic, guidance style, progression stages, hint badges) | Reflects real session state and saved preferences; progression is not marked complete without a real exchange | A / C | Added |

### 3.6 Adaptive Quizzes — Assessment Workspace (14 controls)

| Control | Current behaviour | Class | Status |
| :-- | :-- | :-- | :-- |
| Subject scope select | Updates the planned-set preview and is stored in the saved setup | C | Added |
| Difficulty select | Defaults from preferences; saved | A | — |
| Question format select | Mixed, multiple choice, short answer | A | — |
| Question count | Whole number 1–50 with validation | A | — |
| Source-references and explanations checkboxes | Update the preview and are saved with the setup | C | Added |
| "Save quiz setup" | Saves a configuration locally; toast says it is a setup, not a generated quiz | C | — |
| Saved setup rows (Generate questions, delete) | "Generate questions" is disabled with a reason; delete opens a confirm dialog | D / C | Clear "Not generated" badge |
| Delete confirm / cancel | Removes the saved setup, or closes with no change | C / A | — |
| "Browse study materials" | Opens `/library` | A | — |
| "Attempt history" panel | Stays at 0 attempts and explains that a setup is not a quiz | D | Honest |

### 3.7 Learning Analytics — Learning Performance (8 controls)

| Control | Current behaviour | Class | Status |
| :-- | :-- | :-- | :-- |
| 7 / 30 / 90 day tabs (3) | Change the selected window, the chart copy, the footer count and the measurement note | A | — |
| Local totals strip | Documents, study notes, revision tasks and quiz setups are real local values; accuracy and study time stay `—` | C / D | — |
| Subject coverage | Real notes coverage per subject | C | Added |
| Study activity / Assessment activity panels | Honest empty states; links to Studio and Quizzes | A / D | Honest |
| "Take a quiz", "Study a lesson" | Open `/quizzes` and `/studio`; "Study a lesson" appears in the measurement panel and the activity panel | A | — |
| Trend chart | Stays in a written empty state; no estimated line | D | Honest |

### 3.8 Weakness Detection — Knowledge Diagnostics (7 controls)

| Control | Current behaviour | Class | Status |
| :-- | :-- | :-- | :-- |
| All topics / Critical / Moderate tabs (3) | Filter the list; the list title, count label and empty text follow the filter | A | — |
| Severity distribution strip | Critical, Moderate, On track and Topics assessed all show 0 with the thresholds | D | Added, honest |
| Studio / Tutor / Quiz buttons (3) | Open the matching module | A | — |
| "Review learning analytics" | Opens `/analytics` | A | — |
| Diagnostic rail | Explains the four confirmation steps and "How a gap is confirmed" | A | — |

### 3.9 Revision Planner — Recall and Revision Management (60 controls)

| Control | Current behaviour | Class | Status |
| :-- | :-- | :-- | :-- |
| Stat strip | Due today, Overdue, Upcoming and Completed counts from real tasks | C | Added |
| List / Calendar tabs | Switch the planner view | A | — |
| "Schedule revision" (header, empty state) | Open the create dialog | C | — |
| Title, date, Cancel, Save revision | Validate and create the task; the list, calendar, counts and dashboard update | C | — |
| Due today / Overdue / Upcoming / Completed tabs (4) | Filter with live counts | A | — |
| Row actions (Complete, Reschedule, Delete) | Complete moves the task to Completed; Reschedule opens a prefilled date dialog; Delete opens a confirm dialog | C | Row now says "Manual review task" instead of showing SM-2 interval/ease numbers |
| Reschedule date, Cancel, Save new date | Moves the task, keeps it pending, counts the reschedule | C / A | — |
| Delete confirm / cancel | Remove the task or close with no change | C / A | — |
| Calendar (Today, Previous month, Next month, 31 day cells) | Navigate months with correct year rollover; each day opens the dialog pre-filled with that date; cells show task labels and overflow counts | C / A | — |
| "How revision will work" rail | Explains manual checkpoints now and automatic intervals later; states automatic review is not active | A | Replaces "Spaced review" wording |

### 3.10 Profile & Settings — Personalization and Preferences (12 controls)

| Control | Current behaviour | Class | Status |
| :-- | :-- | :-- | :-- |
| Section index buttons (4) | Scroll to Profile details, Learning preferences, Tutor guidance, Local storage | A | Added |
| Full name, learner category, timezone | Validated, including IANA timezone check | A | — |
| Default explanation depth, preferred quiz difficulty | Validated; drive Studio and Quiz defaults | A | — |
| Daily study goal | Whole minutes 5–720 | A | — |
| Guidance style | Three options; shown in the Tutor context rail | A | — |
| "Save preferences" | Saves to this browser, reloads the form and shows the save time; toast says "Preferences saved on this device" | C | — |
| Saved badge and unsaved-changes text | Follow real stored state and form dirtiness | C | — |

### 3.11 Authentication screens (16 controls)

Unchanged from the first audit: validation works, show/hide password works, links route correctly. Each submit button validates and then states that no account was created or signed in (class D). No password is stored anywhere.

---

## 4. Summary

| Category | Count |
| :-- | --: |
| **Total interactive controls in the seeded workspace** | **294** |
| A — Fully functional UI / local action | ~220 |
| B — Partially functional | **0** |
| C — Frontend-only local persistence | ~48 |
| D — Backend-dependent, disabled or honest | ~26 |
| E — Broken or misleading | **0** |

The exact A/C/D split shifts slightly with row counts; the important result is that no control is half-working, and none claims a result it did not produce.

### Problems found and corrected in this revision

1. **Dashboard was mostly empty hero space.** Replaced by a command center: real local counts, recent documents, recommended next steps, subject coverage, revision queue with complete action, and document-intelligence shortcuts. New users get a working four-step onboarding list.
2. **Library had no search, filter, sort, subject editing or document status detail.** All added, with a real inspector that separates Selected → Validated → Uploaded → Processed. Misleading copy that grouped local subjects with "library storage not connected" was clarified.
3. **Learning Studio was a two-panel placeholder.** Rebuilt as a three-panel workspace with 14 document-intelligence tools, URL deep links, collapsible panels, shared study notes/guide and locally saved flashcards.
4. **Tutor mode was lost on navigation.** Mode, source document and topic now stay for the browser session. No AI reply is simulated; the draft is kept.
5. **Quizzes could not choose a scope and saved only three fields.** Subject scope, source-reference and explanation settings are now part of the saved setup. The UI clearly separates "saved setup" from "generated quiz / attempt history".
6. **Revision planner implied SM-2 was active.** Removed interval/ease numbers and "Spaced review" wording from manual tasks; copy and labels now say manual checkpoint, with automatic review marked as not active.
7. **Analytics and Weaknesses needed real structure.** Added local totals, subject coverage, honest empty panels, severity distribution and diagnostic steps. Filters and windows change visible content.
8. **Visual system was a repeated card grid.** Each module now has its own composition (command center, document manager, editorial workspace, focused tutor, assessment builder/workspace, analytics grid, diagnostic queue, planner with calendar, compact settings index). Midnight Teal tokens were kept and refined (one border, smaller radii, denser metadata, mono labels).

---

## 5. Backend requirements from the original local-mode baseline

The following table records the dependencies identified by the original Phase 1 audit. Backend and connected-mode implementation has since been added, so this is a preserved requirements list rather than the current implementation status. Current code locations, local test evidence, and live-service gaps are tracked in [`COMPLETION_TRACKER.md`](COMPLETION_TRACKER.md).

| Feature | Missing dependency | Phase |
| :-- | :-- | :-- |
| Sign in, sign up, password reset | Supabase Auth, backend JWT verification | 2 |
| Profile and preference sync across devices | Auth profile endpoints | 2 |
| Permanent subject storage, edit and delete | `subjects` table + CRUD endpoints | 3 |
| File upload, private storage, checksum, server-side magic-byte check, delete | Storage bucket + `POST /documents` | 3 |
| Text extraction, OCR, chapter/topic detection, chunking, embeddings | Document worker and pipeline | 4 |
| Smart summaries, keywords, glossary, formulas, tables, concept map | Analysis jobs + `document_insights` + AI provider | 4–5 |
| Study guide and flashcard generation | AI provider + prompt registry | 5 |
| Lesson generation | AI provider + grounding service | 5 |
| Ask your PDF retrieval Q&A and Explain this passage | Chunk retrieval + `ai_usage` + AI provider | 5–6 |
| Document comparison and exam pack | Processed text for both documents + AI provider | 5–6 |
| Knowledge gap detection | Concept coverage analysis + confidence labels | 6 |
| Tutor conversations, hints, citations, progression | Socratic state machine, SSE streaming | 6 |
| Practice question generation, quiz grading and attempts | Adaptive quiz engine, short-answer rubric, atomic submission | 7 |
| Mastery, accuracy, study-time analytics | Attempts and `topic_mastery` tables | 7–9 |
| Automatic spaced review (SM-2) | Revision service | 8 |
| Weakness detection from real attempts | `topic_mastery` + misconception tags | 9 |

See `docs/DOCUMENT_INTELLIGENCE.md` for the pipeline, shared knowledge objects, planned tables and planned API routes.

---

## 6. Testing

Run from `frontend/`:

| Check | Result |
| :-- | :-- |
| `npx tsc --noEmit` | Pass, 0 errors |
| `npm test -- --run` | Pass, 6 files, 26 tests |
| `npm run build` | Pass (only the pre-existing chunk-size warning: 1.19 MB JS / 337 kB gzip) |

Automated coverage (`frontend/tests/unit/`):

- Existing: file validation, shared components, auth/quiz/settings form validation, navigation across the nine modules, library subject create/duplicate, revision schedule/filter/complete/delete/calendar, settings save and remount, tutor empty send and draft retention.
- Added in `workspace.test.tsx`: library upload-status filter and honest empty state, inspector pipeline stages, subject edit persisted across remount, studio note save and restore, tool navigation, Ask your PDF honest notice with kept draft, flashcard create/reveal/delete with persistence, tutor mode surviving a remount in the same session, quiz scope/settings saved locally, dashboard showing real documents, due revision and a data-driven recommendation.

Browser checks against the production build (`http://localhost:4334`, seeded local workspace, headless Edge via DevTools protocol):

- 12 routes × 2 viewports (1440 × 900 and 390 × 844 with mobile emulation): **0 console errors, 0 uncaught exceptions, 0 horizontal overflow** (`document.scrollWidth` equals the viewport at 390; every page fits).
- Real UI flows: created subject "Computer Networks" through the dialog → saved and still visible after reload; added flashcard "What is thrashing?" in Learning Studio → saved and visible after reload; switched tool from Summary to Smart glossary → URL `?tool=glossary` and glossary panel shown; selected Tutor "Concept check" → still selected after visiting Dashboard and returning; completed a revision task → stored status `completed` and Dashboard "Revisions due" dropped; saved Settings name "Ada Lovelace" → saved and restored after reload; Tutor send showed "No message was sent…" and kept the draft.

Visual screenshots captured with the same seeded data at 1440 × 900 and 390 × 844 (device-pixel ratio 2 for mobile). All nine modules plus the flashcards, Ask your PDF and revision-calendar states were inspected. One visual issue found and fixed during review: the dashboard stat detail text was truncated in narrow tiles and now wraps.

What was not tested: real 25 MB upload, real drag gesture with a physical pointer, real touch input, assistive-technology screen-reader passes.

---

## 7. Screenshots (local only, folder is gitignored)

Before (previous audit, 1440 × 900): `screenshots/audit/01-dashboard.png` … `09-settings.png`

After (this revision):

- Desktop 1440 × 900: `screenshots/redesign/desktop/01-dashboard.png`, `02-library.png`, `03-studio.png`, `03-studio-flashcards.png`, `03-studio-ask.png`, `04-tutor.png`, `05-quizzes.png`, `06-analytics.png`, `07-weaknesses.png`, `08-revision.png`, `08-revision-calendar.png`, `09-settings.png`
- Mobile 390 × 844: `screenshots/redesign/mobile/01-dashboard.png` … `09-settings.png` (including `03-studio.png`, `03-studio-flashcards.png`, `03-studio-ask.png`)
