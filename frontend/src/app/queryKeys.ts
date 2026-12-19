export const queryKeys = {
  auth: {
    me: ["auth", "me"] as const,
  },
  subjects: {
    all: ["subjects"] as const,
    detail: (id: string) => ["subjects", id] as const,
  },
  documents: {
    all: (subjectId?: string) => ["documents", { subjectId }] as const,
    detail: (id: string) => ["documents", id] as const,
    status: (id: string) => ["documents", id, "status"] as const,
  },
  learning: {
    topics: (subjectId?: string, documentId?: string) =>
      ["learning", "topics", { subjectId, documentId }] as const,
    lessons: (topicId: string) => ["learning", "lessons", topicId] as const,
  },
  tutor: {
    sessions: (subjectId?: string) => ["tutor", "sessions", { subjectId }] as const,
    sessionDetail: (id: string) => ["tutor", "sessions", id] as const,
  },
  quizzes: {
    all: (subjectId?: string) => ["quizzes", { subjectId }] as const,
    detail: (id: string) => ["quizzes", id] as const,
    attempt: (attemptId: string) => ["quizzes", "attempts", attemptId] as const,
  },
  analytics: {
    overview: (subjectId?: string) => ["analytics", "overview", { subjectId }] as const,
    trends: (window: string, subjectId?: string) =>
      ["analytics", "trends", { window, subjectId }] as const,
    weakTopics: (severity: string, subjectId?: string) =>
      ["analytics", "weak-topics", { severity, subjectId }] as const,
  },
  revision: {
    upcoming: (subjectId?: string) => ["revision", "upcoming", { subjectId }] as const,
  },
  // Device-local data (localStorage). Not server state.
  local: {
    subjects: ["local", "subjects"] as const,
    documents: ["local", "documents"] as const,
    revisionTasks: ["local", "revision-tasks"] as const,
    preferences: ["local", "preferences"] as const,
    quizDrafts: ["local", "quiz-drafts"] as const,
    studyNotes: (documentId: string) => ["local", "study-notes", documentId] as const,
    studyNoteIndex: ["local", "study-notes", "index"] as const,
    flashcards: (documentId: string) => ["local", "flashcards", documentId] as const,
  },
};
