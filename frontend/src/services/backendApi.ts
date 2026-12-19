import { apiFetch, apiRequest, parseApiError, ApiClientError } from "@/services/apiClient";
import type {
  AnalyticsOverview,
  AnalyticsTrendPoint,
  DocumentItem,
  DocumentFileType,
  ProcessingStatus,
  QuizDifficulty,
  QuizQuestion,
  QuizResponseEvaluated,
  QuizType,
  RevisionTask,
  SubjectSummary,
  TopicMasteryDetail,
  TutorMessage,
  TutorMode,
  UserProfile,
  LearningPreferences,
} from "@/types/domain";

export interface MeResponse {
  profile: UserProfile;
  preferences: LearningPreferences;
  quota: {
    tokens_used_today: number;
    daily_token_limit: number;
    estimated_cost_today_usd: number;
    daily_cost_limit_usd: number;
  };
}

export interface DocumentStatusResponse {
  document_id: string;
  processing_status: ProcessingStatus;
  ocr_used: boolean;
  page_count: number | null;
  current_step: string;
  progress_percent: number;
  attempt_count: number;
  error_message: string | null;
}

export interface DocumentDetailResponse {
  document: DocumentItem;
  chapters: Array<{
    id: string;
    title: string;
    chapter_index: number;
    start_page: number | null;
    end_page: number | null;
  }>;
  topics: Array<{
    id: string;
    name: string;
    description: string | null;
    start_page: number | null;
    end_page: number | null;
    mastery_score: number | null;
    weakness_level: string | null;
  }>;
  latest_job: {
    id: string;
    status: ProcessingStatus;
    current_step: string;
    progress_percent: number;
    attempt_count: number;
    error_message: string | null;
  } | null;
}

export interface UploadDocumentResponse {
  document: DocumentItem;
  job: {
    id: string;
    document_id: string;
    status: ProcessingStatus;
    current_step: string;
    progress_percent: number;
    attempt_count: number;
  };
}

export interface SubjectInput {
  name: string;
  description?: string | null;
  color_hex?: string;
  target_exam_date?: string | null;
}

export interface RevisionBuckets {
  overdue: RevisionTask[];
  due_today: RevisionTask[];
  upcoming: RevisionTask[];
  completed: RevisionTask[];
}

export interface TutorSession {
  id: string;
  subject_id: string;
  document_id: string | null;
  topic_id: string | null;
  title: string;
  mode: TutorMode;
  status: "active" | "completed" | "archived";
  understanding_level?: "exploring" | "developing" | "verified";
  created_at: string;
  updated_at?: string;
}

export interface QuizSetSummary {
  id: string;
  subject_id: string;
  document_id: string | null;
  topic_id: string | null;
  title: string;
  difficulty: QuizDifficulty;
  quiz_type: QuizType;
  question_count: number;
  created_at: string;
  subject_name?: string;
  document_title?: string | null;
}

export interface PublicQuiz {
  quiz_set: QuizSetSummary;
  questions: QuizQuestion[];
}

export interface GeneratedQuiz extends PublicQuiz {
  resolved_difficulty: Exclude<QuizDifficulty, "adaptive">;
  ai_provider: string;
  ai_model: string;
}

export interface QuizAttempt {
  id: string;
  quiz_set_id: string;
  status: "in_progress" | "evaluated";
  started_at: string;
  completed_at?: string | null;
  score_percentage?: number | null;
  correct_count?: number | null;
  total_questions: number;
}

export interface EvaluatedQuizResponse {
  attempt: QuizAttempt;
  responses_evaluated: QuizResponseEvaluated[];
  updated_topic_mastery: TopicMasteryDetail[];
  scheduled_revisions: RevisionTask[];
}

export interface FlashcardRecord {
  id: string;
  document_id: string;
  front: string;
  back: string;
  source_page: number | null;
  origin: "manual" | "ai";
  created_at: string;
  updated_at: string;
}

export interface StudyGuideRecord {
  id?: string;
  document_id: string;
  title: string;
  content_markdown: string;
  structured_sections?: Array<Record<string, unknown>>;
  source_citations?: Array<Record<string, unknown>>;
  updated_at?: string;
  [key: string]: unknown;
}

// ------------------------------------------------------------------ account
export function getMe(): Promise<MeResponse> {
  return apiRequest<MeResponse>("/auth/me");
}

export function updateProfile(
  patch: Partial<Pick<UserProfile, "full_name" | "avatar_url" | "learner_category" | "timezone">>,
): Promise<MeResponse> {
  return apiRequest<MeResponse>("/auth/profile", {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

export function updatePreferences(patch: Partial<LearningPreferences>): Promise<MeResponse> {
  return apiRequest<MeResponse>("/auth/preferences", {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

// ------------------------------------------------------------------ subjects
export async function listSubjects(): Promise<SubjectSummary[]> {
  const data = await apiRequest<{ items: SubjectSummary[]; total: number }>("/subjects");
  return data.items;
}

export function createSubject(payload: SubjectInput): Promise<SubjectSummary> {
  return apiRequest<SubjectSummary>("/subjects", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateSubject(id: string, payload: Partial<SubjectInput>): Promise<SubjectSummary> {
  return apiRequest<SubjectSummary>(`/subjects/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deleteSubject(id: string): Promise<void> {
  return apiRequest<void>(`/subjects/${encodeURIComponent(id)}`, { method: "DELETE" });
}

// ------------------------------------------------------------------ documents
export async function listDocuments(subjectId?: string): Promise<DocumentItem[]> {
  const params = new URLSearchParams();
  if (subjectId && subjectId !== "all" && subjectId !== "none") {
    params.set("subject_id", subjectId);
  }
  const query = params.toString();
  const data = await apiRequest<{ items: DocumentItem[]; total: number }>(
    `/documents${query ? `?${query}` : ""}`,
  );
  return data.items;
}

export function uploadDocument(input: {
  file: File;
  subjectId: string;
  title?: string;
}): Promise<UploadDocumentResponse> {
  const form = new FormData();
  form.append("file", input.file, input.file.name);
  form.append("subject_id", input.subjectId);
  if (input.title && input.title.trim()) {
    form.append("title", input.title.trim());
  }
  return apiRequest<UploadDocumentResponse>("/documents", {
    method: "POST",
    body: form,
  });
}

export function getDocumentStatus(documentId: string): Promise<DocumentStatusResponse> {
  return apiRequest<DocumentStatusResponse>(
    `/documents/${encodeURIComponent(documentId)}/status`,
  );
}

export function getDocumentDetail(documentId: string): Promise<DocumentDetailResponse> {
  return apiRequest<DocumentDetailResponse>(`/documents/${encodeURIComponent(documentId)}`);
}

export function reprocessDocument(
  documentId: string,
  jobType: "ingest_document" | "reembed_document" = "ingest_document",
): Promise<{ job: UploadDocumentResponse["job"] }> {
  return apiRequest<{ job: UploadDocumentResponse["job"] }>(
    `/documents/${encodeURIComponent(documentId)}/process`,
    {
      method: "POST",
      body: JSON.stringify({ job_type: jobType }),
    },
  );
}

export function deleteDocument(documentId: string): Promise<void> {
  return apiRequest<void>(`/documents/${encodeURIComponent(documentId)}`, {
    method: "DELETE",
  });
}

/** Download private file bytes with the bearer token so PDF.js can render them inline. */
export async function fetchDocumentBytes(documentId: string): Promise<ArrayBuffer> {
  const response = await apiFetch(`/documents/${encodeURIComponent(documentId)}/file`);
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiClientError(response.status, parseApiError(payload, response.status));
  }
  return response.arrayBuffer();
}

export function isSupportedPreviewType(fileType: DocumentFileType): boolean {
  return fileType === "pdf";
}

// ---------------------------------------------------------- learning studio
export function listDocumentIntelligence(documentId: string): Promise<Record<string, unknown>> {
  return apiRequest(`/documents/${encodeURIComponent(documentId)}/intelligence`);
}

export function generateDocumentTool(
  documentId: string,
  tool: string,
  options: { regenerate?: boolean; count?: number; summary_format?: "short" | "medium" | "detailed"; scope_type?: "full" | "chapter" | "topic"; scope_id?: string | null } = {},
): Promise<Record<string, unknown>> {
  return apiRequest(`/documents/${encodeURIComponent(documentId)}/intelligence/${encodeURIComponent(tool)}`, {
    method: "POST",
    body: JSON.stringify(options),
  });
}

export function askDocument(
  documentId: string,
  question: string,
): Promise<{ answer_markdown: string; sufficient_information: boolean; citations: Array<Record<string, unknown>> }> {
  return apiRequest(`/documents/${encodeURIComponent(documentId)}/ask`, {
    method: "POST",
    body: JSON.stringify({ question }),
  });
}

export function explainDocumentPassage(
  documentId: string,
  passage: string,
  style: "simpler" | "example" | "exam" | "deeper",
): Promise<Record<string, unknown>> {
  return apiRequest(`/documents/${encodeURIComponent(documentId)}/explain-passage`, {
    method: "POST",
    body: JSON.stringify({ passage, style }),
  });
}

export function compareDocuments(documentId: string, otherDocumentId: string): Promise<Record<string, unknown>> {
  return apiRequest(`/documents/${encodeURIComponent(documentId)}/compare`, {
    method: "POST",
    body: JSON.stringify({ document_b_id: otherDocumentId }),
  });
}

export function getDocumentText(documentId: string): Promise<{ items: Array<{ id: string; page_number: number; page_end: number | null; content: string }>; total: number }> {
  return apiRequest(`/documents/${encodeURIComponent(documentId)}/text`);
}

export function getStudyGuide(documentId: string): Promise<StudyGuideRecord> {
  return apiRequest(`/documents/${encodeURIComponent(documentId)}/study-guide`);
}

export function saveStudyGuide(documentId: string, guide: Pick<StudyGuideRecord, "title" | "content_markdown">): Promise<StudyGuideRecord> {
  return apiRequest(`/documents/${encodeURIComponent(documentId)}/study-guide`, {
    method: "PUT",
    body: JSON.stringify({ ...guide, structured_sections: [] }),
  });
}

export async function listDocumentFlashcards(documentId: string): Promise<FlashcardRecord[]> {
  const data = await apiRequest<{ items: FlashcardRecord[] }>(`/documents/${encodeURIComponent(documentId)}/flashcards`);
  return data.items;
}

export function createDocumentFlashcard(documentId: string, front: string, back: string): Promise<FlashcardRecord> {
  return apiRequest(`/documents/${encodeURIComponent(documentId)}/flashcards`, {
    method: "POST",
    body: JSON.stringify({ front, back }),
  });
}

export function generateDocumentFlashcards(documentId: string, count = 8): Promise<Record<string, unknown>> {
  return apiRequest(`/documents/${encodeURIComponent(documentId)}/flashcards/generate`, {
    method: "POST",
    body: JSON.stringify({ count }),
  });
}

export function updateDocumentFlashcard(cardId: string, front: string, back: string): Promise<FlashcardRecord> {
  return apiRequest(`/flashcards/${encodeURIComponent(cardId)}`, {
    method: "PATCH",
    body: JSON.stringify({ front, back }),
  });
}

export function deleteDocumentFlashcard(cardId: string): Promise<void> {
  return apiRequest(`/flashcards/${encodeURIComponent(cardId)}`, { method: "DELETE" });
}

// ------------------------------------------------------------------- tutor
export async function listTutorSessions(subjectId?: string): Promise<TutorSession[]> {
  const query = subjectId ? `?subject_id=${encodeURIComponent(subjectId)}` : "";
  const data = await apiRequest<{ items: TutorSession[] }>(`/tutor/sessions${query}`);
  return data.items;
}

export function createTutorSession(input: {
  subject_id: string;
  document_id?: string | null;
  topic_id?: string | null;
  mode: TutorMode;
  initial_question?: string;
}): Promise<{ session: TutorSession; messages: TutorMessage[]; student_message?: TutorMessage; tutor_message?: TutorMessage }> {
  return apiRequest("/tutor/sessions", { method: "POST", body: JSON.stringify(input) });
}

export function getTutorSession(sessionId: string): Promise<{ session: TutorSession; messages: TutorMessage[] }> {
  return apiRequest(`/tutor/sessions/${encodeURIComponent(sessionId)}`);
}

export function sendTutorMessage(
  sessionId: string,
  content: string,
  options: { signal?: AbortSignal } = {},
): Promise<{ session: TutorSession; student_message: TutorMessage; tutor_message: TutorMessage }> {
  return apiRequest(`/tutor/sessions/${encodeURIComponent(sessionId)}/messages`, {
    method: "POST",
    body: JSON.stringify({ content }),
    signal: options.signal,
  });
}

export interface TutorStreamCallbacks {
  onStart?: () => void;
  onDelta?: (text: string) => void;
}

export async function streamTutorMessage(
  sessionId: string,
  content: string,
  options: { signal: AbortSignal; callbacks?: TutorStreamCallbacks },
): Promise<{ session: TutorSession; student_message: TutorMessage; tutor_message: TutorMessage }> {
  const response = await apiFetch(`/tutor/sessions/${encodeURIComponent(sessionId)}/messages/stream`, {
    method: "POST",
    body: JSON.stringify({ content }),
    signal: options.signal,
  });
  const fallbackToJson = async () => {
    if (options.signal.aborted) throw new DOMException("The request was aborted.", "AbortError");
    const result = await sendTutorMessage(sessionId, content, { signal: options.signal });
    options.callbacks?.onDelta?.(result.tutor_message.content);
    return result;
  };
  // A rolling deployment may briefly have an API version without the stream route.
  // Fall back only before an SSE body starts so a partially persisted turn is never retried.
  if ([404, 405, 501].includes(response.status)) return fallbackToJson();
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const error = parseApiError(payload, response.status);
    throw new ApiClientError(response.status, error);
  }
  if (!response.headers.get("content-type")?.includes("text/event-stream") || !response.body) {
    return fallbackToJson();
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: { session: TutorSession; student_message: TutorMessage; tutor_message: TutorMessage } | null = null;
  const dispatch = (frame: string) => {
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return;
    const data = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
    if (eventName === "start") options.callbacks?.onStart?.();
    else if (eventName === "delta" && typeof data.text === "string") options.callbacks?.onDelta?.(data.text);
    else if (eventName === "complete") {
      result = data as typeof result;
    } else if (eventName === "error") {
      throw new Error(typeof data.message === "string" ? data.message : "The tutor could not complete this response.");
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let boundary: RegExpExecArray | null;
      const separator = /\r?\n\r?\n/g;
      while ((boundary = separator.exec(buffer))) {
        const frame = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        separator.lastIndex = 0;
        dispatch(frame);
      }
      if (done) break;
    }
    if (buffer.trim()) dispatch(buffer);
  } finally {
    reader.releaseLock();
  }
  if (!result) throw new Error("The tutor stream ended before a complete response was saved.");
  return result;
}

export function requestTutorHint(sessionId: string, targetHintLevel?: number): Promise<Record<string, unknown>> {
  return apiRequest(`/tutor/sessions/${encodeURIComponent(sessionId)}/hints`, {
    method: "POST",
    body: JSON.stringify(targetHintLevel ? { target_hint_level: targetHintLevel } : {}),
  });
}

export function updateTutorSession(sessionId: string, input: { status?: "active" | "completed" | "archived"; title?: string }): Promise<TutorSession> {
  return apiRequest(`/tutor/sessions/${encodeURIComponent(sessionId)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

// -------------------------------------------------------------------- quiz
export function generateQuiz(input: {
  subject_id: string;
  document_id?: string | null;
  topic_id?: string | null;
  difficulty: QuizDifficulty;
  quiz_type: QuizType;
  question_count: number;
}): Promise<GeneratedQuiz> {
  return apiRequest("/quizzes/generate", { method: "POST", body: JSON.stringify(input) });
}

export async function listQuizSets(subjectId?: string): Promise<QuizSetSummary[]> {
  const query = subjectId ? `?subject_id=${encodeURIComponent(subjectId)}` : "";
  const data = await apiRequest<{ items: QuizSetSummary[] }>(`/quizzes${query}`);
  return data.items;
}

export function getQuizSet(quizSetId: string): Promise<PublicQuiz> {
  return apiRequest(`/quizzes/${encodeURIComponent(quizSetId)}`);
}

export function startQuizAttempt(quizSetId: string): Promise<{ attempt: QuizAttempt; questions: QuizQuestion[]; quiz_set: QuizSetSummary }> {
  return apiRequest(`/quizzes/${encodeURIComponent(quizSetId)}/attempts`, { method: "POST" });
}

export function submitQuizAttempt(
  attemptId: string,
  responses: Array<{ question_id: string; user_answer: string; response_time_seconds?: number }>,
  durationSeconds?: number,
): Promise<EvaluatedQuizResponse> {
  return apiRequest(`/quizzes/attempts/${encodeURIComponent(attemptId)}/submit`, {
    method: "POST",
    body: JSON.stringify({ responses, duration_seconds: durationSeconds }),
  });
}

export async function listQuizAttempts(quizSetId: string): Promise<QuizAttempt[]> {
  const data = await apiRequest<{ items: QuizAttempt[] }>(`/quizzes/${encodeURIComponent(quizSetId)}/attempts`);
  return data.items;
}

export function getQuizAttempt(attemptId: string): Promise<{ attempt: QuizAttempt; quiz_set: QuizSetSummary; breakdown: QuizResponseEvaluated[] }> {
  return apiRequest(`/quizzes/attempts/${encodeURIComponent(attemptId)}`);
}

// --------------------------------------------------------------- analytics
export function getAnalyticsOverview(subjectId?: string): Promise<AnalyticsOverview> {
  const query = subjectId ? `?subject_id=${encodeURIComponent(subjectId)}` : "";
  return apiRequest(`/analytics/overview${query}`);
}

export function getAnalyticsTrends(window: "7d" | "30d" | "90d", subjectId?: string): Promise<{ window: string; points: AnalyticsTrendPoint[] }> {
  const params = new URLSearchParams({ window });
  if (subjectId) params.set("subject_id", subjectId);
  return apiRequest(`/analytics/trends?${params.toString()}`);
}

export async function getWeakTopics(severity: "all" | "critical" | "moderate" = "all"): Promise<TopicMasteryDetail[]> {
  const data = await apiRequest<{ items: TopicMasteryDetail[] }>(`/analytics/weak-topics?severity=${severity}`);
  return data.items;
}

export async function getMasteryTopics(subjectId?: string): Promise<TopicMasteryDetail[]> {
  const query = subjectId ? `?subject_id=${encodeURIComponent(subjectId)}` : "";
  const data = await apiRequest<{ items: TopicMasteryDetail[] }>(`/analytics/topics${query}`);
  return data.items;
}

// --------------------------------------------------------------- revision
export function getRevisionBuckets(subjectId?: string): Promise<RevisionBuckets> {
  const query = subjectId ? `?subject_id=${encodeURIComponent(subjectId)}` : "";
  return apiRequest(`/revision/upcoming${query}`);
}

export function createRevision(input: {
  title?: string;
  subject_id?: string | null;
  topic_id?: string | null;
  scheduled_for: string;
  priority?: 1 | 2 | 3;
  notes?: string | null;
}): Promise<RevisionTask> {
  return apiRequest("/revision", { method: "POST", body: JSON.stringify(input) });
}

export function completeRevision(taskId: string, recallQuality = 4): Promise<{ completed_task: RevisionTask; next_scheduled_task: RevisionTask }> {
  return apiRequest(`/revision/${encodeURIComponent(taskId)}/complete`, {
    method: "POST",
    body: JSON.stringify({ recall_quality: recallQuality }),
  });
}

export function rescheduleRevision(taskId: string, scheduledFor: string): Promise<RevisionTask> {
  return apiRequest(`/revision/${encodeURIComponent(taskId)}/reschedule`, {
    method: "PATCH",
    body: JSON.stringify({ scheduled_for: scheduledFor }),
  });
}

export function skipRevision(taskId: string): Promise<RevisionTask> {
  return apiRequest(`/revision/${encodeURIComponent(taskId)}/reschedule`, {
    method: "PATCH",
    body: JSON.stringify({ status: "skipped" }),
  });
}

export function deleteRevision(taskId: string): Promise<void> {
  return apiRequest(`/revision/${encodeURIComponent(taskId)}`, { method: "DELETE" });
}
