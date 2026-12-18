export type LearnerCategory =
  | "school"
  | "college"
  | "competitive_exam"
  | "independent"
  | "professional";

export type ExplanationDepth = "beginner" | "intermediate" | "advanced" | "exam_focused";
export type QuizDifficulty = "easy" | "medium" | "hard" | "adaptive";
export type QuizQuestionDifficulty = "easy" | "medium" | "hard";
export type QuizType = "mcq" | "short_answer" | "mixed";
export type TutorHintStrictness = "socratic" | "guided" | "concise";
export type TutorMode = "socratic" | "concept_check" | "exam_prep";
export type ProcessingStatus = "pending" | "processing" | "completed" | "failed";
export type WeaknessLevel = "none" | "moderate" | "critical";
export type RevisionTaskStatus = "pending" | "completed" | "skipped";
export type DocumentFileType = "pdf" | "pptx" | "docx";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  learner_category: LearnerCategory;
  timezone: string;
}

export interface LearningPreferences {
  default_explanation_depth: ExplanationDepth;
  preferred_quiz_difficulty: QuizDifficulty;
  daily_study_goal_minutes: number;
  tutor_hint_strictness: TutorHintStrictness;
  preferred_ai_provider: "gemini" | "openai" | null;
}

export interface SubjectSummary {
  id: string;
  name: string;
  description: string | null;
  color_hex: string;
  target_exam_date: string | null;
  document_count: number;
  topic_count: number;
  average_mastery_score: number | null;
  created_at: string;
}

export interface DocumentItem {
  id: string;
  subject_id: string;
  title: string;
  original_filename: string;
  file_type: DocumentFileType;
  file_size_bytes: number;
  page_count: number | null;
  processing_status: ProcessingStatus;
  ocr_used: boolean;
  summary_markdown: string | null;
  error_message: string | null;
  created_at: string;
}

export interface ProcessingJobSummary {
  id: string;
  document_id: string;
  status: ProcessingStatus;
  current_step: string;
  progress_percent: number;
  attempt_count: number;
  error_message: string | null;
}

export interface SourceCitation {
  chunk_id: string;
  document_id: string;
  page_number: number;
  excerpt: string;
}

export interface TopicWithMastery {
  id: string;
  subject_id: string;
  document_id: string;
  chapter_id: string | null;
  name: string;
  description: string | null;
  start_page: number | null;
  end_page: number | null;
  mastery_score: number | null;
  weakness_level: WeaknessLevel | null;
}

export interface TutorMessage {
  id: string;
  session_id: string;
  sequence_number: number;
  role: "student" | "tutor" | "system";
  content: string;
  is_hint: boolean;
  hint_level: 0 | 1 | 2 | 3;
  detected_misconception: string | null;
  understanding_verified: boolean;
  source_citations: SourceCitation[];
  created_at: string;
}

export interface QuizQuestionOption {
  id: string;
  text: string;
}

export interface QuizQuestion {
  id: string;
  quiz_set_id: string;
  question_index: number;
  question_type: "mcq" | "short_answer";
  difficulty: QuizQuestionDifficulty;
  prompt: string;
  options: QuizQuestionOption[] | null;
  source_page_numbers: number[];
}

export interface QuizResponseEvaluated {
  question_id: string;
  user_answer: string;
  is_correct: boolean;
  score_awarded: number;
  correct_answer?: string;
  explanation?: string;
  ai_feedback: string | null;
  misconception_detected: string | null;
}

export interface TopicMasteryDetail {
  topic_id: string;
  topic_name: string;
  subject_id: string;
  subject_name: string;
  mastery_score: number;
  accuracy_rate: number;
  attempts_count: number;
  weakness_level: WeaknessLevel;
  misconception_tags: string[];
  recommended_action: "studio" | "tutor" | "quiz";
}

export interface AnalyticsOverview {
  has_activity: boolean;
  overall_mastery_score: number;
  average_accuracy_percent: number;
  total_study_minutes: number;
  quizzes_completed: number;
  due_revisions_count: number;
  active_subjects_count: number;
}

export interface AnalyticsTrendPoint {
  date: string;
  accuracy_percent: number;
  study_minutes: number;
  quizzes_taken: number;
}

export interface RevisionTask {
  id: string;
  subject_id: string | null;
  subject_name?: string;
  topic_id: string | null;
  topic_name?: string;
  title: string;
  status: RevisionTaskStatus;
  is_overdue: boolean;
  priority: 1 | 2 | 3;
  scheduled_for: string;
  interval_days: number;
  ease_factor: number;
  repetition_number: number;
  rescheduled_count: number;
  notes: string | null;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details: unknown;
  request_id?: string;
}
