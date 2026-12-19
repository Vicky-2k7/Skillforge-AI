import { useEffect, useMemo, useRef, useState } from "react";
import type * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { ChevronLeft, ChevronRight, Download, FileWarning, Loader2, Minus, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetchDocumentBytes } from "@/services/backendApi";

interface PdfPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documentId: string | null;
  filename: string;
  initialPage?: number;
  onPassageSelected?: (text: string) => void;
}

type PdfDocument = Awaited<ReturnType<typeof pdfjsLib.getDocument>["promise"]>;
type PreviewState = { status: "loading"; message: string } | { status: "ready" } | { status: "error"; message: string };

function highlightText(text: string, term: string) {
  if (!term.trim()) return text;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.split(new RegExp(`(${escaped})`, "gi")).map((part, index) =>
    part.toLowerCase() === term.toLowerCase()
      ? <mark key={`${part}-${index}`} className="rounded bg-warning/30 text-foreground">{part}</mark>
      : part,
  );
}

export function PdfPreviewDialog({
  open,
  onOpenChange,
  documentId,
  filename,
  initialPage = 1,
  onPassageSelected,
}: PdfPreviewDialogProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<PreviewState>({ status: "loading", message: "Loading private PDF bytes…" });
  const [pdf, setPdf] = useState<PdfDocument | null>(null);
  const [bytes, setBytes] = useState<ArrayBuffer | null>(null);
  const [pageTexts, setPageTexts] = useState<string[]>([]);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchMessage, setSearchMessage] = useState("");
  const [selectedText, setSelectedText] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open || !documentId) return;
    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
    setPdf(null);
    setBytes(null);
    setPageTexts([]);
    setState({ status: "loading", message: "Loading private PDF bytes…" });
    setPageNumber(Math.max(1, initialPage));
    setSelectedText("");

    const load = async () => {
      try {
        // PDF.js touches DOMMatrix during module initialization. Load it only when
        // the reader opens so non-browser runtimes (for example jsdom) can import
        // routes and library components without requiring a canvas implementation.
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        const fileBytes = await fetchDocumentBytes(documentId);
        if (cancelled) return;
        setBytes(fileBytes);
        loadingTask = pdfjs.getDocument({ data: new Uint8Array(fileBytes) });
        const document = await loadingTask.promise;
        if (cancelled) return;
        setState({ status: "loading", message: "Indexing page text for search…" });
        const extracted: string[] = [];
        for (let page = 1; page <= document.numPages; page += 1) {
          if (cancelled) return;
          const pageProxy = await document.getPage(page);
          const content = await pageProxy.getTextContent();
          extracted.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" ").replace(/\s+/g, " ").trim());
        }
        if (!cancelled) {
          setPdf(document);
          setPageTexts(extracted);
          setState({ status: "ready" });
          setPageNumber(Math.min(document.numPages, Math.max(1, initialPage)));
        }
      } catch (error) {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : "The PDF preview could not be loaded.";
        setState({ status: "error", message: message.includes("InvalidPDF") ? "The server did not return a readable PDF." : message });
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (loadingTask) void loadingTask.destroy().catch(() => undefined);
    };
  }, [open, documentId, attempt, initialPage]);

  useEffect(() => {
    if (!pdf || state.status !== "ready" || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: ReturnType<Awaited<ReturnType<PdfDocument["getPage"]>>["render"]> | null = null;
    const render = async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;
        const canvas = canvasRef.current;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("This browser cannot draw PDF previews.");
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: 1.15 * zoom });
        canvas.width = Math.floor(viewport.width * pixelRatio);
        canvas.height = Math.floor(viewport.height * pixelRatio);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        renderTask = page.render({
          canvas,
          canvasContext: context,
          viewport,
          transform: pixelRatio !== 1 ? [pixelRatio, 0, 0, pixelRatio, 0, 0] : undefined,
        });
        await renderTask.promise;
      } catch (error) {
        if (!cancelled && error instanceof Error && !error.name.includes("RenderingCancelled")) {
          setState({ status: "error", message: error.message });
        }
      }
    };
    void render();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdf, pageNumber, zoom, state.status]);

  useEffect(() => {
    if (open && state.status === "ready" && pdf) {
      setPageNumber(Math.min(pdf.numPages, Math.max(1, initialPage)));
    }
  }, [initialPage, open, pdf, state.status]);

  const currentPageText = pageTexts[pageNumber - 1] ?? "";
  const download = () => {
    if (!bytes) return;
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };
  const findNext = () => {
    const normalized = searchTerm.trim().toLocaleLowerCase();
    if (!normalized) { setSearchMessage("Enter a word or phrase to search."); return; }
    const start = pageNumber % Math.max(pageTexts.length, 1);
    const order = [...Array(pageTexts.length).keys()].map((index) => (start + index) % pageTexts.length);
    const found = order.find((index) => pageTexts[index]?.toLocaleLowerCase().includes(normalized));
    if (found === undefined) {
      setSearchMessage("No matching page was found.");
      return;
    }
    setPageNumber(found + 1);
    setSearchMessage(`Match on page ${found + 1} of ${pageTexts.length}.`);
  };
  const selectedTextReady = useMemo(() => selectedText.trim().length >= 10, [selectedText]);
  const captureSelection = () => {
    const selection = window.getSelection();
    const text = selection?.toString().trim() ?? "";
    if (textRef.current && selection?.anchorNode && textRef.current.contains(selection.anchorNode)) setSelectedText(text);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94vh] max-w-5xl overflow-hidden">
        <DialogHeader>
          <DialogTitle className="truncate text-sm">{filename}</DialogTitle>
          <DialogDescription className="text-xs">
            {state.status === "ready"
              ? `${pdf?.numPages ?? 0} page${pdf?.numPages === 1 ? "" : "s"} loaded from private storage`
              : state.status === "error" ? "The PDF preview could not be shown" : state.message}
          </DialogDescription>
        </DialogHeader>

        {state.status === "ready" && pdf ? <div className="flex flex-wrap items-center gap-1.5 border-y border-border py-2">
          <Button type="button" size="sm" variant="secondary" aria-label="Previous page" disabled={pageNumber <= 1} onClick={() => setPageNumber((value) => Math.max(1, value - 1))}><ChevronLeft className="h-3.5 w-3.5" /></Button>
          <label className="flex items-center gap-1 text-[10px] text-foreground-secondary">Page<input aria-label="Page number" className="h-8 w-14 rounded border border-border bg-canvas px-2 text-center text-xs text-foreground" type="number" min={1} max={pdf.numPages} value={pageNumber} onChange={(event) => setPageNumber(Math.min(pdf.numPages, Math.max(1, Number(event.target.value) || 1)))} />of {pdf.numPages}</label>
          <Button type="button" size="sm" variant="secondary" aria-label="Next page" disabled={pageNumber >= pdf.numPages} onClick={() => setPageNumber((value) => Math.min(pdf.numPages, value + 1))}><ChevronRight className="h-3.5 w-3.5" /></Button>
          <span className="mx-1 h-5 border-l border-border" />
          <Button type="button" size="sm" variant="ghost" aria-label="Zoom out" disabled={zoom <= 0.6} onClick={() => setZoom((value) => Math.max(0.6, Number((value - 0.2).toFixed(1))))}><Minus className="h-3 w-3" /></Button><span className="min-w-10 text-center text-[10px] text-foreground-muted">{Math.round(zoom * 100)}%</span><Button type="button" size="sm" variant="ghost" aria-label="Zoom in" disabled={zoom >= 2.4} onClick={() => setZoom((value) => Math.min(2.4, Number((value + 0.2).toFixed(1))))}><Plus className="h-3 w-3" /></Button>
          <form className="ml-auto flex min-w-[180px] flex-1 items-center gap-1.5 sm:flex-none" onSubmit={(event) => { event.preventDefault(); findNext(); }}><input aria-label="Search document" className="h-8 min-w-0 flex-1 rounded border border-border bg-canvas px-2 text-[11px] text-foreground" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Search document text" /><Button type="submit" size="sm" variant="secondary" aria-label="Find in document"><Search className="h-3.5 w-3.5" /></Button></form>
          <Button type="button" size="sm" variant="ghost" onClick={download}><Download className="mr-1 h-3.5 w-3.5" />Download</Button>
          {onPassageSelected ? <Button type="button" size="sm" variant="secondary" disabled={!selectedTextReady} onClick={() => { onPassageSelected(selectedText); onOpenChange(false); }}>Use selected passage</Button> : null}
        </div> : null}
        {searchMessage && state.status === "ready" ? <p role="status" className="text-[10px] text-foreground-muted">{searchMessage}</p> : null}

        {state.status === "error" ? <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger/5 px-3.5 py-3 text-xs leading-relaxed text-danger"><FileWarning aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /><div className="space-y-2"><p>{state.message}</p><Button type="button" size="sm" variant="secondary" onClick={() => setAttempt((value) => value + 1)}>Retry preview</Button></div></div> : state.status === "loading" ? <div role="status" className="flex items-center justify-center gap-2 py-12 text-xs text-foreground-secondary"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-teal" />{state.message}</div> : <div className="max-h-[68vh] overflow-y-auto rounded-lg bg-canvas/50 p-3">
          <canvas ref={canvasRef} aria-label={`PDF page ${pageNumber}`} className="mx-auto mb-3 block max-w-full rounded border border-border bg-white shadow-sm" />
          <section className="mx-auto max-w-[780px] rounded-lg border border-border bg-surface/80 p-4">
            <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold text-primary-soft"><FileWarning aria-hidden="true" className="h-3 w-3" />Selectable extracted text · page {pageNumber}</div>
            <div ref={textRef} onMouseUp={captureSelection} onKeyUp={captureSelection} className="select-text whitespace-pre-wrap text-[12px] leading-7 text-foreground">
              {currentPageText ? highlightText(currentPageText, searchTerm) : <span className="text-foreground-muted">No selectable text was extracted from this page. The PDF page image is still available above.</span>}
            </div>
          </section>
        </div>}
      </DialogContent>
    </Dialog>
  );
}
