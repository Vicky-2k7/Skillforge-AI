import type {
  DocumentFileType,
  ExplanationDepth,
  LearnerCategory,
  QuizDifficulty,
  QuizType,
  RevisionTaskStatus,
  TutorHintStrictness,
} from "@/types/domain";

/**
 * Browser-local workspace data.
 *
 * These records live in `localStorage` only. They are temporary, device-local
 * state for features that have no backend yet. They are NOT a database and they
 * are never presented as server-persisted data.
 */

const STORAGE_PREFIX = "skillforge.local.v1";

export const LOCAL_STORAGE_KEYS = {
  subjects: `${STORAGE_PREFIX}.subjects`,
  documents: `${STORAGE_PREFIX}.documents`,
  revisionTasks: `${STORAGE_PREFIX}.revisionTasks`,
  preferences: `${STORAGE_PREFIX}.preferences`,
  quizDrafts: `${STORAGE_PREFIX}.quizDrafts`,
  studyNotes: `${STORAGE_PREFIX}.studyNotes`,
  flashcards: `${STORAGE_PREFIX}.flashcards`,
} as const;

export interface LocalSubject {
  id: string;
  name: string;
  description: string | null;
  color_hex: string;
  created_at: string;
}

export interface LocalDocument {
  id: string;
  subject_id: string;
  title: string;
  original_filename: string;
  file_type: DocumentFileType;
  file_size_bytes: number;
  created_at: string;
  /** Set only when the document is opened in Learning Studio on this device. */
  last_opened_at: string | null;
}

export interface LocalRevisionTask {
  id: string;
  title: string;
  subject_id: string | null;
  scheduled_for: string;
  status: RevisionTaskStatus;
  notes: string | null;
  interval_days: number;
  ease_factor: number;
  repetition_number: number;
  rescheduled_count: number;
  priority: 1 | 2 | 3;
  created_at: string;
}

export interface LocalPreferences {
  fullName: string;
  learnerCategory: LearnerCategory;
  timezone: string;
  defaultExplanationDepth: ExplanationDepth;
  preferredQuizDifficulty: QuizDifficulty;
  dailyStudyGoalMinutes: number;
  tutorHintStrictness: TutorHintStrictness;
  saved_at: string | null;
}

export interface LocalQuizDraft {
  id: string;
  difficulty: QuizDifficulty;
  quiz_type: QuizType;
  question_count: number;
  subject_id: string | null;
  include_source_refs: boolean;
  show_explanations: boolean;
  created_at: string;
}

export interface LocalFlashcard {
  id: string;
  document_id: string;
  front: string;
  back: string;
  created_at: string;
  updated_at: string;
}

const DEFAULT_PREFERENCES: LocalPreferences = {
  fullName: "",
  learnerCategory: "college",
  timezone: "UTC",
  defaultExplanationDepth: "intermediate",
  preferredQuizDifficulty: "adaptive",
  dailyStudyGoalMinutes: 45,
  tutorHintStrictness: "socratic",
  saved_at: null,
};

export function isLocalStorageAvailable(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const probe = `${STORAGE_PREFIX}.probe`;
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (!isLocalStorageAvailable()) {
    throw new Error(
      "This browser blocks local storage. The change was not saved on this device.",
    );
  }
  window.localStorage.setItem(key, JSON.stringify(value));
}

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function readList<T>(key: string): T[] {
  const value = readJson<unknown>(key, []);
  return Array.isArray(value) ? (value as T[]) : [];
}

function byNewestFirst<T extends { created_at: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/* ------------------------------- Subjects ------------------------------- */

export function listSubjects(): LocalSubject[] {
  return byNewestFirst(readList<LocalSubject>(LOCAL_STORAGE_KEYS.subjects));
}

export function createSubject(input: {
  name: string;
  description?: string;
  color_hex: string;
}): LocalSubject {
  const subjects = readList<LocalSubject>(LOCAL_STORAGE_KEYS.subjects);
  const name = input.name.trim();
  const duplicate = subjects.some((subject) => subject.name.toLowerCase() === name.toLowerCase());
  if (duplicate) {
    throw new Error(`You already have a subject named "${name}".`);
  }
  const subject: LocalSubject = {
    id: createId("subject"),
    name,
    description: input.description?.trim() ? input.description.trim() : null,
    color_hex: input.color_hex,
    created_at: new Date().toISOString(),
  };
  writeJson(LOCAL_STORAGE_KEYS.subjects, [...subjects, subject]);
  return subject;
}

export function updateSubject(
  subjectId: string,
  input: { name: string; description?: string; color_hex: string },
): LocalSubject {
  const subjects = readList<LocalSubject>(LOCAL_STORAGE_KEYS.subjects);
  const existing = subjects.find((subject) => subject.id === subjectId);
  if (!existing) {
    throw new Error("This subject no longer exists in this browser.");
  }
  const name = input.name.trim();
  const duplicate = subjects.some(
    (subject) =>
      subject.id !== subjectId && subject.name.toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) {
    throw new Error(`You already have a subject named "${name}".`);
  }
  const updated: LocalSubject = {
    ...existing,
    name,
    description: input.description?.trim() ? input.description.trim() : null,
    color_hex: input.color_hex.toUpperCase(),
  };
  writeJson(
    LOCAL_STORAGE_KEYS.subjects,
    subjects.map((subject) => (subject.id === subjectId ? updated : subject)),
  );
  return updated;
}

export function deleteSubject(subjectId: string): void {
  writeJson(
    LOCAL_STORAGE_KEYS.subjects,
    readList<LocalSubject>(LOCAL_STORAGE_KEYS.subjects).filter((item) => item.id !== subjectId),
  );
  writeJson(
    LOCAL_STORAGE_KEYS.documents,
    readList<LocalDocument>(LOCAL_STORAGE_KEYS.documents).map((document) =>
      document.subject_id === subjectId ? { ...document, subject_id: "" } : document,
    ),
  );
}

/* ------------------------------- Documents ------------------------------ */

function normalizeDocument(document: LocalDocument): LocalDocument {
  return { ...document, last_opened_at: document.last_opened_at ?? null };
}

export function listDocuments(): LocalDocument[] {
  return byNewestFirst(readList<LocalDocument>(LOCAL_STORAGE_KEYS.documents)).map(
    normalizeDocument,
  );
}

export function addDocument(input: {
  subject_id: string;
  original_filename: string;
  title: string;
  file_type: DocumentFileType;
  file_size_bytes: number;
}): LocalDocument {
  const documents = readList<LocalDocument>(LOCAL_STORAGE_KEYS.documents).map(normalizeDocument);
  const duplicate = documents.some(
    (document) =>
      document.original_filename.toLowerCase() === input.original_filename.toLowerCase() &&
      document.file_size_bytes === input.file_size_bytes &&
      document.subject_id === input.subject_id,
  );
  if (duplicate) {
    throw new Error(`"${input.original_filename}" is already in this subject.`);
  }
  const document: LocalDocument = {
    id: createId("document"),
    subject_id: input.subject_id,
    title: input.title,
    original_filename: input.original_filename,
    file_type: input.file_type,
    file_size_bytes: input.file_size_bytes,
    created_at: new Date().toISOString(),
    last_opened_at: null,
  };
  writeJson(LOCAL_STORAGE_KEYS.documents, [...documents, document]);
  return document;
}

export function touchDocument(documentId: string): void {
  const documents = readList<LocalDocument>(LOCAL_STORAGE_KEYS.documents).map(normalizeDocument);
  const exists = documents.some((document) => document.id === documentId);
  if (!exists) return;
  const now = new Date().toISOString();
  writeJson(
    LOCAL_STORAGE_KEYS.documents,
    documents.map((document) =>
      document.id === documentId ? { ...document, last_opened_at: now } : document,
    ),
  );
}

export function removeDocument(documentId: string): void {
  writeJson(
    LOCAL_STORAGE_KEYS.documents,
    readList<LocalDocument>(LOCAL_STORAGE_KEYS.documents).filter((item) => item.id !== documentId),
  );
  writeJson(
    LOCAL_STORAGE_KEYS.flashcards,
    readList<LocalFlashcard>(LOCAL_STORAGE_KEYS.flashcards).filter(
      (card) => card.document_id !== documentId,
    ),
  );
  const notes = readJson<StudyNoteMap>(LOCAL_STORAGE_KEYS.studyNotes, {});
  if (notes[documentId]) {
    const next = { ...notes };
    delete next[documentId];
    writeJson(LOCAL_STORAGE_KEYS.studyNotes, next);
  }
}

/* ------------------------------- Revision ------------------------------- */

export function listRevisionTasks(): LocalRevisionTask[] {
  return [...readList<LocalRevisionTask>(LOCAL_STORAGE_KEYS.revisionTasks)].sort((a, b) =>
    a.scheduled_for.localeCompare(b.scheduled_for),
  );
}

export function createRevisionTask(input: {
  title: string;
  scheduled_for: string;
  subject_id?: string | null;
  notes?: string | null;
}): LocalRevisionTask {
  const tasks = readList<LocalRevisionTask>(LOCAL_STORAGE_KEYS.revisionTasks);
  const task: LocalRevisionTask = {
    id: createId("revision"),
    title: input.title.trim(),
    subject_id: input.subject_id ?? null,
    scheduled_for: input.scheduled_for,
    status: "pending",
    notes: input.notes?.trim() ? input.notes.trim() : null,
    interval_days: 1,
    ease_factor: 2.5,
    repetition_number: 0,
    rescheduled_count: 0,
    priority: 2,
    created_at: new Date().toISOString(),
  };
  writeJson(LOCAL_STORAGE_KEYS.revisionTasks, [...tasks, task]);
  return task;
}

export function setRevisionStatus(taskId: string, status: RevisionTaskStatus): void {
  writeJson(
    LOCAL_STORAGE_KEYS.revisionTasks,
    readList<LocalRevisionTask>(LOCAL_STORAGE_KEYS.revisionTasks).map((task) =>
      task.id === taskId ? { ...task, status } : task,
    ),
  );
}

export function rescheduleRevisionTask(taskId: string, scheduledFor: string): void {
  writeJson(
    LOCAL_STORAGE_KEYS.revisionTasks,
    readList<LocalRevisionTask>(LOCAL_STORAGE_KEYS.revisionTasks).map((task) =>
      task.id === taskId
        ? {
            ...task,
            scheduled_for: scheduledFor,
            status: "pending",
            rescheduled_count: task.rescheduled_count + 1,
          }
        : task,
    ),
  );
}

export function deleteRevisionTask(taskId: string): void {
  writeJson(
    LOCAL_STORAGE_KEYS.revisionTasks,
    readList<LocalRevisionTask>(LOCAL_STORAGE_KEYS.revisionTasks).filter(
      (task) => task.id !== taskId,
    ),
  );
}

/* ------------------------------ Preferences ----------------------------- */

export function getPreferences(): LocalPreferences {
  const stored = readJson<Partial<LocalPreferences>>(LOCAL_STORAGE_KEYS.preferences, {});
  return { ...DEFAULT_PREFERENCES, ...stored };
}

export function savePreferences(input: Omit<LocalPreferences, "saved_at">): LocalPreferences {
  const preferences: LocalPreferences = {
    ...DEFAULT_PREFERENCES,
    ...input,
    saved_at: new Date().toISOString(),
  };
  writeJson(LOCAL_STORAGE_KEYS.preferences, preferences);
  return preferences;
}

/* ------------------------------- Quiz drafts ---------------------------- */

export function listQuizDrafts(): LocalQuizDraft[] {
  return byNewestFirst(readList<LocalQuizDraft>(LOCAL_STORAGE_KEYS.quizDrafts)).map((draft) => ({
    ...draft,
    subject_id: draft.subject_id ?? null,
    include_source_refs: draft.include_source_refs ?? true,
    show_explanations: draft.show_explanations ?? true,
  }));
}

export function saveQuizDraft(input: {
  difficulty: QuizDifficulty;
  quiz_type: QuizType;
  question_count: number;
  subject_id?: string | null;
  include_source_refs?: boolean;
  show_explanations?: boolean;
}): LocalQuizDraft {
  const drafts = readList<LocalQuizDraft>(LOCAL_STORAGE_KEYS.quizDrafts);
  const draft: LocalQuizDraft = {
    id: createId("quiz"),
    difficulty: input.difficulty,
    quiz_type: input.quiz_type,
    question_count: input.question_count,
    subject_id: input.subject_id ?? null,
    include_source_refs: input.include_source_refs ?? true,
    show_explanations: input.show_explanations ?? true,
    created_at: new Date().toISOString(),
  };
  writeJson(LOCAL_STORAGE_KEYS.quizDrafts, [...drafts, draft]);
  return draft;
}

export function deleteQuizDraft(draftId: string): void {
  writeJson(
    LOCAL_STORAGE_KEYS.quizDrafts,
    readList<LocalQuizDraft>(LOCAL_STORAGE_KEYS.quizDrafts).filter(
      (draft) => draft.id !== draftId,
    ),
  );
}

/* ------------------------------ Study notes ----------------------------- */

type StudyNoteMap = Record<string, { text: string; saved_at: string }>;

export function getStudyNote(documentId: string): string {
  const notes = readJson<StudyNoteMap>(LOCAL_STORAGE_KEYS.studyNotes, {});
  return notes[documentId]?.text ?? "";
}

export function listStudyNoteDocumentIds(): string[] {
  return Object.keys(readJson<StudyNoteMap>(LOCAL_STORAGE_KEYS.studyNotes, {}));
}

export function saveStudyNote(documentId: string, text: string): void {
  const notes = readJson<StudyNoteMap>(LOCAL_STORAGE_KEYS.studyNotes, {});
  const next: StudyNoteMap = { ...notes };
  if (text.trim().length === 0) {
    delete next[documentId];
  } else {
    next[documentId] = { text, saved_at: new Date().toISOString() };
  }
  writeJson(LOCAL_STORAGE_KEYS.studyNotes, next);
}

/* ------------------------------- Flashcards ----------------------------- */

export function listFlashcards(documentId?: string): LocalFlashcard[] {
  const cards = readList<LocalFlashcard>(LOCAL_STORAGE_KEYS.flashcards);
  const filtered = documentId ? cards.filter((card) => card.document_id === documentId) : cards;
  return [...filtered].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export function createFlashcard(input: {
  document_id: string;
  front: string;
  back: string;
}): LocalFlashcard {
  const cards = readList<LocalFlashcard>(LOCAL_STORAGE_KEYS.flashcards);
  const now = new Date().toISOString();
  const card: LocalFlashcard = {
    id: createId("card"),
    document_id: input.document_id,
    front: input.front.trim(),
    back: input.back.trim(),
    created_at: now,
    updated_at: now,
  };
  writeJson(LOCAL_STORAGE_KEYS.flashcards, [...cards, card]);
  return card;
}

export function updateFlashcard(
  cardId: string,
  input: { front: string; back: string },
): LocalFlashcard {
  const cards = readList<LocalFlashcard>(LOCAL_STORAGE_KEYS.flashcards);
  const existing = cards.find((card) => card.id === cardId);
  if (!existing) {
    throw new Error("This flashcard no longer exists in this browser.");
  }
  const updated: LocalFlashcard = {
    ...existing,
    front: input.front.trim(),
    back: input.back.trim(),
    updated_at: new Date().toISOString(),
  };
  writeJson(
    LOCAL_STORAGE_KEYS.flashcards,
    cards.map((card) => (card.id === cardId ? updated : card)),
  );
  return updated;
}

export function deleteFlashcard(cardId: string): void {
  writeJson(
    LOCAL_STORAGE_KEYS.flashcards,
    readList<LocalFlashcard>(LOCAL_STORAGE_KEYS.flashcards).filter((card) => card.id !== cardId),
  );
}
