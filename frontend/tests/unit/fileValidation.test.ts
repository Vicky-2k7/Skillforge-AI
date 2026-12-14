import { describe, expect, it } from "vitest";
import { MAX_UPLOAD_SIZE_BYTES, validateDocumentFile } from "@/utils/fileValidation";

describe("validateDocumentFile", () => {
  it("accepts valid pdf, pptx, and docx files within 25 MB", () => {
    const pdf = new File(["%PDF-1.4 sample"], "notes.pdf", { type: "application/pdf" });
    const pptx = new File(["zip"], "slides.pptx", {
      type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    });
    const docx = new File(["zip"], "outline.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });

    expect(validateDocumentFile(pdf)).toEqual({ valid: true, fileType: "pdf", error: null });
    expect(validateDocumentFile(pptx)).toEqual({ valid: true, fileType: "pptx", error: null });
    expect(validateDocumentFile(docx)).toEqual({ valid: true, fileType: "docx", error: null });
  });

  it("rejects unsupported extensions and mismatched MIME types", () => {
    const exe = new File(["MZ"], "malware.exe", { type: "application/octet-stream" });
    const spoofed = new File(["text"], "notes.pdf", { type: "text/plain" });

    expect(validateDocumentFile(exe).valid).toBe(false);
    expect(validateDocumentFile(spoofed).valid).toBe(false);
  });

  it("rejects empty files and files exceeding 25 MB", () => {
    const empty = new File([], "empty.pdf", { type: "application/pdf" });
    const huge = new File(["x"], "huge.pdf", { type: "application/pdf" });
    Object.defineProperty(huge, "size", { value: MAX_UPLOAD_SIZE_BYTES + 1 });

    expect(validateDocumentFile(empty).error).toContain("empty");
    expect(validateDocumentFile(huge).error).toContain("25 MB");
  });
});
