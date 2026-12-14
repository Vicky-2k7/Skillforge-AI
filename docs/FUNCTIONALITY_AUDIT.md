# SkillForge AI — Functionality Audit

**Phase:** 1 (frontend foundation only). No Phase 2 work was started.
**Audit scope:** every interactive control in all nine modules, the authentication screens, and the shared layout shell.
**Method:** source review of every page and shared component, then a real browser run (production build served with `vite preview`) on all nine routes. Each control was clicked, typed into, or opened in the browser. Automated tests cover the main flows (`frontend/tests/unit/`).

---

## 1. Classification legend

| Code | Meaning |
| :-- | :-- |
| **A** | Fully functional. Performs its whole advertised action and produces the expected result. |
| **B** | Partially functional. Works, but an expected part of the behaviour is missing. |
| **C** | Frontend-only. Performs a real local action. Its full purpose needs a backend later. Data lives in this browser only. |
| **D** | Backend-dependent. Cannot work until a server, database, file store, or AI service exists. |
| **E** | Broken or misleading. Looks functional, does nothing, or implies functionality that does not exist. |

**There are no category B controls at present.** Nothing is half-built: a control either works locally, or it is disabled with a written reason.

---

## 2. Browser-local storage (new)

A small module, `frontend/src/services/localWorkspace.ts`, holds device-local data. `frontend/src/hooks/useWorkspaceStore.ts` exposes it through the project's existing React Query cache. No second state library was added.

| Key | Contents |
| :-- | :-- |
| `skillforge.local.v1.subjects` | Subject name, description, accent colour, created date |
| `skillforge.local.v1.documents` | File name, type, size, parent subject, added date. **No file bytes.** |
| `skillforge.local.v1.studyNotes` | One note per chosen document |
| `skillforge.local.v1.revisionTasks` | Title, date, status, reschedule count |
| `skillforge.local.v1.quizDrafts` | Difficulty, format, question count |
| `skillforge.local.v1.preferences` | Profile and learning preferences |

Every screen that reads or writes this data says "on this device" or "in this browser". Nothing is presented as an account, a server save, or a database record. No sensitive data is stored: file contents, passwords, and tokens are never written.

Clearing browser site data removes all of it. That is stated on the Library, Revision, Studio, Quizzes, and Settings screens.

---

## 3. Control inventory

### 3.1 Shared shell (15 controls)

| Control | Current behaviour | Class | Fix / status |
| :-- | :-- | :-- | :-- |
| 9 sidebar module links | Route to the correct page, with active state | A | — |
| "Sign in or create account" link | Opens `/login` | A | — |
| Top bar "Revisions" link | Opens `/revision` | A | — |
| Top bar "My Library" link | Opens `/library` | A | — |
| Mobile menu button | Opens the drawer, locks page scroll | A | — |
| Drawer close button (×) | Closes the drawer | A | — |
| Drawer backdrop | Closes the drawer | A | — |
| Escape key in drawer | Closes the drawer | A | — |

### 3.2 Dashboard (6 controls)

| Control | Current behaviour | Class | Fix / status |
| :-- | :-- | :-- | :-- |
| "Open My Library" | Opens `/library` | A | — |
| "Explore Learning Studio" | Opens `/studio` | A | — |
| "View analytics" | Opens `/analytics` | A | — |
| "Open planner" | Opens `/revision` | A | — |
| "View topics" | Opens `/weaknesses` | A | — |
| "See all revision tasks" | Opens `/revision`; shown only when tasks exist | A | Added |
| Revisions-due metric + queue | Reads real local revision tasks; other metrics stay `—` | C | Was a static `—`. Now live for revisions only; mastery, time, and quiz counts stay blank until the backend exists |

### 3.3 My Library (18 controls)

| Control | Current behaviour | Class | Fix / status |
| :-- | :-- | :-- | :-- |
| "New subject" (header) | Opens the create dialog | C | Works |
| "New subject" (empty state) | Opens the create dialog | C | Works |
| Subject name field | Required, trim, max 120 characters | A | — |
| Description field | Optional, max 400 characters | A | — |
| Accent colour field | Required 6-digit hex, error text on bad input | A | — |
| "Cancel" in dialog | Closes without saving, keeps typed data cleared on reopen | A | Was validate-only |
| "Save subject" | Creates a subject and shows it in the list at once | C | **Was E**: only fired "ready to save when storage is connected" |
| Subject delete icon | Opens a confirm dialog | C | Added |
| Delete-subject confirm | Removes the subject; documents stay, marked "No subject" | C | Added |
| Delete-subject cancel | Closes with no change | A | Added |
| "Add to subject" select | Chooses the subject for new files | C | Added |
| "Choose File" | Opens the real file picker | C | **Was E**: button did nothing because the whole panel was disabled |
| Hidden file input | Accepts `.pdf`, `.pptx`, `.docx` only | C | Fixed |
| Drag-and-drop zone | Accepts a dropped file, shows a drag state | C | Fixed |
| Clear-file (×) | Removes the chosen file before saving | A | Fixed |
| Document "Remove" | Opens a confirm dialog | C | Added |
| Remove-document confirm | Deletes the local record; the original file is untouched | C | Added |
| Remove-document cancel | Closes with no change | A | Added |

File checks that now run for real: extension, MIME type, empty file, and the 25 MB limit. The selected file shows its name, size, type, and a "Valid" badge. A rejected file shows an alert and is not listed. A duplicate name in the same subject is refused with a message.

**Honesty limits:** only the name, type, and size are stored. File contents are not read, parsed, uploaded, or processed. Each record carries a "Not uploaded" badge.

### 3.4 Learning Studio (9 controls)

| Control | Current behaviour | Class | Fix / status |
| :-- | :-- | :-- | :-- |
| Beginner / Intermediate / Advanced / Exam focus tabs (4) | Change the explanation depth; the workspace header follows | A | Was label-only; now the chosen depth is the starting value from saved preferences |
| Source document select | Lists documents saved on this device; selecting one fills the reader panel | C | Added |
| Study notes field | Per-document draft, enabled only with a source | C | Added |
| "Save note" | Persists the note in this browser; disabled when unchanged | C | Added |
| "Browse My Library" | Opens `/library`; shown when no document exists | A | — |
| "Generate lesson" | **Disabled.** Reason shown: needs the AI provider and document processing | D | **Was E**: the empty state implied a lesson could be generated |

Selecting a source updates the header, the file details, the notes target, and the lesson empty-state text. No lesson text is ever invented.

### 3.5 Socratic AI Tutor (7 controls)

| Control | Current behaviour | Class | Fix / status |
| :-- | :-- | :-- | :-- |
| Socratic / Concept check / Exam prep tabs (3) | Change the session mode; the header and note follow | A | — |
| Prompt field | Required, 2–2000 characters, live counter | A | Fixed |
| Send button | Disabled until the prompt has 2+ characters | D | **Was E**: it showed a toast and cleared the draft, which looked like a send |
| Prompt submit | Shows "No message was sent" and **keeps the draft** | D | Fixed |
| "Clear draft" | Empties the field and the notice | A | Added |
| "Add study material" | Opens `/library` when no source exists | A | Added |
| Saved-source count | States how many documents exist on this device | C | Added |

Validation runs on this device. No reply is generated, and no sample conversation is shown.

### 3.6 Adaptive Quizzes (9 controls)

| Control | Current behaviour | Class | Fix / status |
| :-- | :-- | :-- | :-- |
| Difficulty select | Saves the choice; default comes from preferences | A | — |
| Question format select | Mixed, multiple choice, short answer | A | — |
| Question count | Whole number, 1–50, with error text | A | — |
| "Save quiz setup" | Saves the setup and lists it in the workspace | C | **Was E**: validated the form and saved nothing |
| "Generate questions" | **Disabled.** Reason: needs the AI quiz service | D | Added, honest |
| Draft delete icon | Opens a confirm dialog | C | Added |
| Delete-draft confirm | Removes the saved setup | C | Added |
| Delete-draft cancel | Closes with no change | A | Added |
| "Browse study materials" | Opens `/library` | A | — |

Each saved setup shows its format, difficulty, and a "Not generated" badge. No questions, grading, or mastery numbers are produced.

### 3.7 Learning Analytics (5 controls)

| Control | Current behaviour | Class | Fix / status |
| :-- | :-- | :-- | :-- |
| 7 / 30 / 90 day tabs (3) | Change the selected window and the empty-state text | A | **Was E**: the window changed but the copy never did |
| "Take a quiz" | Opens `/quizzes` | A | — |
| "Study a lesson" | Opens `/studio` | A | — |

The chart has no data source, so it stays in a written empty state. It does not draw an estimated line.

### 3.8 Weakness Detection (7 controls)

| Control | Current behaviour | Class | Fix / status |
| :-- | :-- | :-- | :-- |
| All / Critical / Moderate tabs (3) | Filter the topic list; the count label follows the filter | A | **Was E**: the tab changed a label over an always-empty list with no counts |
| Studio / Tutor / Quiz buttons (3) | Open the matching module | A | — |
| "Review learning analytics" | Opens `/analytics` | A | — |

The list stays empty and says why: a topic needs one evaluated answer before it can appear.

### 3.9 Revision Planner (24 controls)

| Control | Current behaviour | Class | Fix / status |
| :-- | :-- | :-- | :-- |
| List / Calendar tabs | Switch the planner view | A | — |
| "Schedule revision" (header) | Opens the create dialog | C | **Was E**: validated the task and saved nothing |
| "Schedule revision" (empty state) | Opens the create dialog | C | Added |
| Title field | Required, 2–140 characters | C | Fixed |
| Date field | Required date, defaults to today | C | Fixed |
| "Cancel" | Closes without saving | A | — |
| "Save revision" | Creates the task, moves to the right tab, updates the count | C | Fixed |
| Due today / Overdue / Upcoming / Completed tabs (4) | Filter by status and date, with live counts | A | **Was E**: the tabs filtered an always-empty list |
| "Complete" | Marks the task complete; it moves to Completed | C | Added |
| "Reschedule" | Opens a date dialog for that task | C | Added |
| Reschedule date field | Pre-filled with the current date | C | Added |
| "Save new date" | Moves the task, keeps it pending, counts the change | C | Added |
| Reschedule "Cancel" | Closes with no change | A | Added |
| Row delete icon | Opens a confirm dialog | C | Added |
| Delete confirm / delete cancel | Remove the task, or close with no change | C / A | Added |
| Calendar previous / next month | Move one month, correctly, including year rollover | A | Fixed (label updates) |
| Calendar "Today" | Returns to the current month | A | Added |
| Calendar day cell (31 cells) | Opens the create dialog with that date filled in | C | Added |
| Day-cell task labels | Show saved tasks on their day, plus an overflow count | C | Added |

Saved tasks appear in the list, on the calendar day, and in the dashboard queue. Nothing is described as permanently saved: the screen states that tasks live in this browser.

### 3.10 Profile & Settings (8 controls)

| Control | Current behaviour | Class | Fix / status |
| :-- | :-- | :-- | :-- |
| Full name | Required, 2–100 characters | A | — |
| Learner category | Five options | A | — |
| Timezone | Required IANA name, with an error for bad input | A | Added pattern check |
| Default explanation depth | Four options | A | Now used by Learning Studio |
| Preferred quiz difficulty | Four options | A | Now used by Adaptive Quizzes |
| Daily study goal | Whole minutes, 5–720 | A | — |
| Tutor guidance style | Three options | A | — |
| "Save preferences" | Writes to this browser, reloads the form, shows the save time | C | **Was E**: validated and saved nothing |

Saved values reload on the next visit and change the Studio and Quiz defaults. The page says the data is not synced to an account.

### 3.11 Authentication screens (16 controls)

| Control | Current behaviour | Class | Fix / status |
| :-- | :-- | :-- | :-- |
| Email field (login) | Format check with inline error | A | — |
| Password field (login) | Minimum 8 characters | A | — |
| Show / hide password | Toggles the input type and the label | A | — |
| "Sign In" | Validates, then states that no account was signed in | D | **Was E**: the toast said auth "connects in Phase 2" after a click |
| "Forgot password?" | Opens `/forgot-password` | A | — |
| "Create an account" | Opens `/register` | A | — |
| Full name, email, password, confirm (register, 4) | Validation plus a password-match rule | A | — |
| "Create Account" | Validates, then states that no account was created | D | Fixed wording |
| "Sign in" link | Opens `/login` | A | — |
| Reset email field | Format check | A | — |
| "Validate Email" | Validates, then states that no email was sent | D | Fixed wording |
| "Return to Sign In" | Opens `/login` | A | — |
| "Back to workspace" | Opens `/dashboard` | A | — |

Each screen now carries a short line under the submit button that says accounts are not connected. No password is stored anywhere.

---

## 4. Summary

| Category | Count |
| :-- | --: |
| **Total interactive controls audited** | **124** |
| A — Fully functional | **88** |
| B — Partially functional | **0** |
| C — Frontend-only (works locally, needs backend for full purpose) | **30** |
| D — Backend-dependent (disabled or honest) | **6** |
| E — Broken or misleading | **0** |

### Misleading controls found and fixed (14)

These controls looked functional but were not. Each one is now either genuinely functional, or disabled with a written reason.

1. Library "New subject": validated, saved nothing. → Saves locally.
2. Library subject form submit: "ready to save when storage is connected". → Saves locally.
3. Library upload panel: disabled, so the picker never opened. → Opens and validates.
4. Library "Choose File": active-looking, no effect. → Opens the picker.
5. Revision "Schedule revision": validated, saved nothing. → Saves locally.
6. Revision status tabs: filtered a list that could never have items. → Real filters with counts.
7. Revision calendar: static grid, no tasks, no interaction. → Tasks show; days open the dialog.
8. Revision day cells: not clickable. → Pre-fill the new task date.
9. Quiz "Validate quiz setup": validated, saved nothing. → Saves a real setup.
10. Studio depth tabs: changed only a label. → Change depth and drive the workspace header.
11. Studio empty state implied lesson generation. → Disabled action with a written dependency.
12. Tutor send: cleared the draft after a validation toast. → Keeps the draft, states nothing was sent.
13. Settings "Validate preferences": validated, saved nothing. → Saves and reloads.
14. Analytics window tabs and Weakness severity tabs: changed a label over fixed empty content. → The window and filter now change the visible content and counts.

### What was removed

- Duplicate "validate only" submit wording ("Validate subject", "Validate task", "Validate preferences", "Validate quiz setup") — each action now names what it really does.
- The old ambiguous upload-disabled state, replaced by a real picker that stores file details.

---

## 5. What still needs backend development

These items are blocked by later phases. They are shown as disabled or as clearly labelled empty states. None of them is simulated.

| Feature | Missing dependency | Phase |
| :-- | :-- | :-- |
| Sign in, sign up, password reset | Supabase Auth, backend JWT verification | 2 |
| Real profile and preference sync across devices | `PATCH /auth/profile`, `PATCH /auth/preferences` | 2 |
| Permanent subject storage | `subjects` table + subject CRUD endpoints | 3 |
| Real file upload, storage, checksum, delete | Private Supabase Storage bucket + `POST /documents` | 3 |
| File type checking by magic bytes (server side) | `documents/validator.py` | 3 |
| Document processing, page/topic extraction | Document worker, extractors, OCR, RAG pipeline | 4 |
| Lesson generation | AI provider + grounding service | 5 |
| Tutor conversation, hints, citations | Socratic state machine, SSE streaming | 6 |
| Quiz generation and grading | Adaptive quiz engine, short-answer rubric | 7 |
| Mastery, accuracy, study-time analytics | Attempts and `topic_mastery` tables | 7–9 |
| Automatic spaced-review scheduling (SM-2) | Revision service | 8 |
| Weakness detection from real attempts | `topic_mastery` + misconception tags | 9 |

---

## 6. Testing

Run from `frontend/`:

| Check | Result |
| :-- | :-- |
| `npx tsc --noEmit` | Pass, 0 errors |
| `npm test -- --run` | Pass, 5 files, 18 tests |
| `npm run build` | Pass (only the pre-existing chunk-size warning: 1.10 MB JS / 317 kB gzip) |

Test coverage added for the new behaviour (`frontend/tests/unit/interactions.test.tsx`):

- Create a subject, then add a validated PDF and see it listed as "Not uploaded".
- Refuse a duplicate subject name.
- Schedule a revision, read the live tab counts, complete it, delete it.
- Move the calendar to the next month.
- Save preferences, then remount the page and read the saved name back.
- Tutor: send stays disabled while empty, the notice says nothing was sent, the draft is kept.

Browser checks made against the production build (`vite preview`, 1440 × 900):

- Library: created "Operating Systems"; added `chapter-1.pdf`; the record appears with a "Not uploaded" badge; `setup.exe` was refused with the extension alert; the bad file did not change the document count.
- Studio: the source select lists the saved document; selecting it fills the reader; a note was typed and saved, and the saved JSON contains the note text.
- Revision: scheduled a task for 2026-12-18; counts showed "Upcoming (1)"; the calendar showed the task on day 18; a day click opened the dialog already set to 2026-12-18; rescheduling to 2026-12-20 updated the task and the row date.
- Dashboard: "Revisions due" and the queue read from the local tasks.
- Quizzes: saving produced a real draft record with a disabled "Generate questions" button.
- Tutor: the empty prompt kept Send disabled; after typing, the alert read "No message was sent…" and the draft stayed.
- Analytics: switching to 7 days changed both the window label and the empty-state text.
- Settings: saving wrote the preferences record and showed the save toast.

What was not tested in the browser: the 25 MB size rejection (a real 25 MB file was not produced), drag-and-drop with a real drag gesture, and mobile touch behaviour. Size rejection is covered by the existing unit test.

---

## 7. Screenshots

Local only, not committed (the folder is gitignored):

- `screenshots/audit/01-dashboard.png`
- `screenshots/audit/02-library.png`
- `screenshots/audit/03-studio.png`
- `screenshots/audit/04-tutor.png`
- `screenshots/audit/05-quizzes.png`
- `screenshots/audit/06-analytics.png`
- `screenshots/audit/07-weaknesses.png`
- `screenshots/audit/08-revision.png`
- `screenshots/audit/09-settings.png`
