import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/app/queryKeys";
import {
  addDocument,
  createRevisionTask,
  createSubject,
  deleteQuizDraft,
  deleteRevisionTask,
  deleteSubject,
  getPreferences,
  getStudyNote,
  listDocuments,
  listQuizDrafts,
  listRevisionTasks,
  listSubjects,
  removeDocument,
  rescheduleRevisionTask,
  savePreferences,
  saveQuizDraft,
  saveStudyNote,
  setRevisionStatus,
  type LocalPreferences,
} from "@/services/localWorkspace";
import type { QuizDifficulty, QuizType, RevisionTaskStatus } from "@/types/domain";

/**
 * Hooks over the browser-local store. React Query keeps the local reads in one
 * cache; every write invalidates the affected key so the UI updates at once.
 */

export function useSubjects() {
  return useQuery({
    queryKey: queryKeys.local.subjects,
    queryFn: listSubjects,
    initialData: listSubjects,
    staleTime: Infinity,
  });
}

export function useCreateSubject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; description?: string; color_hex: string }) =>
      createSubject(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.local.subjects }),
  });
}

export function useDeleteSubject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (subjectId: string) => deleteSubject(subjectId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.local.subjects });
      await queryClient.invalidateQueries({ queryKey: queryKeys.local.documents });
    },
  });
}

export function useDocuments() {
  return useQuery({
    queryKey: queryKeys.local.documents,
    queryFn: listDocuments,
    initialData: listDocuments,
    staleTime: Infinity,
  });
}

export function useAddDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      subject_id: string;
      original_filename: string;
      title: string;
      file_type: "pdf" | "pptx" | "docx";
      file_size_bytes: number;
    }) => addDocument(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.local.documents }),
  });
}

export function useRemoveDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (documentId: string) => removeDocument(documentId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.local.documents }),
  });
}

export function useRevisionTasks() {
  return useQuery({
    queryKey: queryKeys.local.revisionTasks,
    queryFn: listRevisionTasks,
    initialData: listRevisionTasks,
    staleTime: Infinity,
  });
}

export function useCreateRevisionTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { title: string; scheduled_for: string; subject_id?: string | null }) =>
      createRevisionTask(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.local.revisionTasks }),
  });
}

export function useSetRevisionStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; status: RevisionTaskStatus }) =>
      setRevisionStatus(input.id, input.status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.local.revisionTasks }),
  });
}

export function useRescheduleRevision() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; scheduled_for: string }) =>
      rescheduleRevisionTask(input.id, input.scheduled_for),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.local.revisionTasks }),
  });
}

export function useDeleteRevision() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (taskId: string) => deleteRevisionTask(taskId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.local.revisionTasks }),
  });
}

export function usePreferences() {
  return useQuery({
    queryKey: queryKeys.local.preferences,
    queryFn: getPreferences,
    initialData: getPreferences,
    staleTime: Infinity,
  });
}

export function useSavePreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Omit<LocalPreferences, "saved_at">) => savePreferences(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.local.preferences }),
  });
}

export function useQuizDrafts() {
  return useQuery({
    queryKey: queryKeys.local.quizDrafts,
    queryFn: listQuizDrafts,
    initialData: listQuizDrafts,
    staleTime: Infinity,
  });
}

export function useSaveQuizDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { difficulty: QuizDifficulty; quiz_type: QuizType; question_count: number }) =>
      saveQuizDraft(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.local.quizDrafts }),
  });
}

export function useDeleteQuizDraft() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (draftId: string) => deleteQuizDraft(draftId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.local.quizDrafts }),
  });
}

export function useStudyNote(documentId: string | undefined) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.local.studyNotes(documentId ?? ""),
    queryFn: () => getStudyNote(documentId ?? ""),
    enabled: Boolean(documentId),
    initialData: documentId ? getStudyNote(documentId) : "",
    staleTime: Infinity,
  });

  const save = useMutation({
    mutationFn: async (input: { documentId: string; text: string }) =>
      saveStudyNote(input.documentId, input.text),
    onSuccess: (_data, variables) =>
      queryClient.invalidateQueries({ queryKey: queryKeys.local.studyNotes(variables.documentId) }),
  });

  return { note: query.data, save };
}
