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
  created_at: string;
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

export function listDocuments(): LocalDocument[] {
  return byNewestFirst(readList<LocalDocument>(LOCAL_STORAGE_KEYS.documents));
}

export function addDocument(input: {
  subject_id: string;
  original_filename: string;
  title: string;
  file_type: DocumentFileType;
  file_size_bytes: number;
}): LocalDocument {
  const documents = readList<LocalDocument>(LOCAL_STORAGE_KEYS.documents);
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
  };
  writeJson(LOCAL_STORAGE_KEYS.documents, [...documents, document]);
  return document;
}

export function removeDocument(documentId: string): void {
  writeJson(
    LOCAL_STORAGE_KEYS.documents,
    readList<LocalDocument>(LOCAL_STORAGE_KEYS.documents).filter((item) => item.id !== documentId),
  );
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
  return byNewestFirst(readList<LocalQuizDraft>(LOCAL_STORAGE_KEYS.quizDrafts));
}

export function saveQuizDraft(input: {
  difficulty: QuizDifficulty;
  quiz_type: QuizType;
  question_count: number;
}): LocalQuizDraft {
  const drafts = readList<LocalQuizDraft>(LOCAL_STORAGE_KEYS.quizDrafts);
  const draft: LocalQuizDraft = {
    id: createId("quiz"),
    difficulty: input.difficulty,
    quiz_type: input.quiz_type,
    question_count: input.question_count,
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
