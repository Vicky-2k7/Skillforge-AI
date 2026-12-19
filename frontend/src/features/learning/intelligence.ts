import {
  BookOpen,
  CircleDashed,
  GitCompare,
  GraduationCap,
  Highlighter,
  KeyRound,
  Layers,
  ListChecks,
  MessageSquare,
  Network,
  NotebookPen,
  ScanText,
  Sigma,
  Table2,
  type LucideIcon,
} from "lucide-react";

export type IntelligenceToolId =
  | "summary"
  | "chapter-summary"
  | "keywords"
  | "glossary"
  | "formulas"
  | "concept-map"
  | "tables"
  | "study-guide"
  | "flashcards"
  | "practice"
  | "ask"
  | "compare"
  | "exam-prep"
  | "explain"
  | "gaps";

export type IntelligenceToolGroup = "Understand" | "Extract" | "Practise" | "Ask";

export interface IntelligenceTool {
  id: IntelligenceToolId;
  label: string;
  group: IntelligenceToolGroup;
  icon: LucideIcon;
  description: string;
  /** Short, precise statement of what the tool is waiting for. */
  dependency: string;
  /** "local" when part of the tool genuinely works on this device. */
  availability: "backend" | "local-part";
}

export const INTELLIGENCE_TOOLS: IntelligenceTool[] = [
  {
    id: "summary",
    label: "Smart summary",
    group: "Understand",
    icon: ScanText,
    description: "Full-document, chapter-wise or topic-wise summaries with important takeaways.",
    dependency: "Needs text extraction, chapter detection and the AI provider.",
    availability: "backend",
  },
  {
    id: "keywords",
    label: "Keywords & concepts",
    group: "Extract",
    icon: KeyRound,
    description: "Important terms, recurring words and central concepts with frequency and pages.",
    dependency: "Needs keyword extraction over the extracted text.",
    availability: "backend",
  },
  {
    id: "glossary",
    label: "Smart glossary",
    group: "Extract",
    icon: BookOpen,
    description: "Technical terms with simple definitions, detailed explanations and page links.",
    dependency: "Needs concept extraction and the AI provider.",
    availability: "backend",
  },
  {
    id: "formulas",
    label: "Formulas & equations",
    group: "Extract",
    icon: Sigma,
    description: "Identify formulas, explain symbols and keep the chapter or topic source.",
    dependency: "Needs layout-aware extraction and formula detection.",
    availability: "backend",
  },
  {
    id: "concept-map",
    label: "Concept map",
    group: "Understand",
    icon: Network,
    description: "Show how concepts connect: hierarchy, dependencies and related topics.",
    dependency: "Needs extracted concepts and their relationships.",
    availability: "backend",
  },
  {
    id: "tables",
    label: "Tables & comparisons",
    group: "Extract",
    icon: Table2,
    description: "Pull out comparison tables so differences are easy to review.",
    dependency: "Needs table detection during document processing.",
    availability: "backend",
  },
  {
    id: "study-guide",
    label: "Study guide",
    group: "Understand",
    icon: NotebookPen,
    description: "Turn source material into editable study notes with definitions and examples.",
    dependency: "The generator needs the AI service. Your own notes save on this device now.",
    availability: "local-part",
  },
  {
    id: "flashcards",
    label: "Flashcards",
    group: "Practise",
    icon: Layers,
    description: "Question-and-answer cards for active recall. Write cards now; generation needs AI.",
    dependency: "Automatic card generation needs the AI service. Manual cards save on this device.",
    availability: "local-part",
  },
  {
    id: "practice",
    label: "Practice questions",
    group: "Practise",
    icon: ListChecks,
    description: "MCQs, short answers and conceptual questions drawn from selected topics.",
    dependency: "Needs topic extraction, the quiz engine and an AI provider.",
    availability: "backend",
  },
  {
    id: "ask",
    label: "Ask your PDF",
    group: "Ask",
    icon: MessageSquare,
    description: "Ask questions about this document and get answers with page references.",
    dependency: "Needs retrieval over document chunks and the AI provider.",
    availability: "local-part",
  },
  {
    id: "compare",
    label: "Compare documents",
    group: "Ask",
    icon: GitCompare,
    description: "Compare two documents for overlapping topics, differences and missing concepts.",
    dependency: "Needs processed text for both documents.",
    availability: "backend",
  },
  {
    id: "exam-prep",
    label: "Exam preparation",
    group: "Understand",
    icon: GraduationCap,
    description: "Collect definitions, practice material and revision notes in one place.",
    dependency: "Needs document processing. It never predicts real examination questions.",
    availability: "backend",
  },
  {
    id: "explain",
    label: "Explain this passage",
    group: "Ask",
    icon: Highlighter,
    description: "Paste a passage to get simpler wording, an example and the source reference.",
    dependency: "Needs the AI provider. Paste a passage now and the draft is kept locally.",
    availability: "local-part",
  },
  {
    id: "gaps",
    label: "Knowledge gaps",
    group: "Practise",
    icon: CircleDashed,
    description: "Flag concepts that are referenced but not explained, and missing prerequisites.",
    dependency: "Needs full-document analysis. Unverified AI guesses are never shown as gaps.",
    availability: "backend",
  },
];

export const INTELLIGENCE_TOOL_GROUPS: IntelligenceToolGroup[] = [
  "Understand",
  "Extract",
  "Practise",
  "Ask",
];

export const TOOL_IDS = INTELLIGENCE_TOOLS.map((tool) => tool.id);

export function getIntelligenceTool(id: string | null | undefined): IntelligenceTool {
  return INTELLIGENCE_TOOLS.find((tool) => tool.id === id) ?? INTELLIGENCE_TOOLS[0];
}

/** Icon map used by the dashboard shortcuts. */
export const TOOL_ICONS: Record<IntelligenceToolId, LucideIcon> = Object.fromEntries(
  INTELLIGENCE_TOOLS.map((tool) => [tool.id, tool.icon]),
) as Record<IntelligenceToolId, LucideIcon>;

