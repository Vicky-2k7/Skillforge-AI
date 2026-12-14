import type { DocumentFileType } from "@/types/domain";

export const MAX_UPLOAD_SIZE_BYTES = 25 * 1024 * 1024; // 25 MiB

const ALLOWED_EXTENSION_MAP: Record<string, DocumentFileType> = {
  ".pdf": "pdf",
  ".pptx": "pptx",
  ".docx": "docx",
};

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export interface FileValidationResult {
  valid: boolean;
  fileType: DocumentFileType | null;
  error: string | null;
}

export function validateDocumentFile(file: File): FileValidationResult {
  const lowerName = file.name.toLowerCase();
  const matchedExt = Object.keys(ALLOWED_EXTENSION_MAP).find((ext) => lowerName.endsWith(ext));

  if (!matchedExt) {
    return {
      valid: false,
      fileType: null,
      error: "Unsupported file extension. Only .pdf, .pptx, and .docx files are accepted.",
    };
  }

  if (file.type && !ALLOWED_MIME_TYPES.has(file.type)) {
    return {
      valid: false,
      fileType: null,
      error: `Unsupported MIME type (${file.type}). Select a valid PDF, PPTX, or DOCX document.`,
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      fileType: null,
      error: "Selected file is empty (0 bytes).",
    };
  }

  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return {
      valid: false,
      fileType: null,
      error: "File exceeds the 25 MB upload limit.",
    };
  }

  return {
    valid: true,
    fileType: ALLOWED_EXTENSION_MAP[matchedExt],
    error: null,
  };
}
