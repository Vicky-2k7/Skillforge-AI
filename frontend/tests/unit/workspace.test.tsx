import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AppProviders } from "@/app/providers";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { LearningStudioPage } from "@/features/learning/LearningStudioPage";
import { LibraryPage } from "@/features/library/LibraryPage";
import { QuizzesPage } from "@/features/quizzes/QuizzesPage";
import { TutorPage } from "@/features/tutor/TutorPage";
import {
  addDocument,
  createRevisionTask,
  createSubject,
  LOCAL_STORAGE_KEYS,
} from "@/services/localWorkspace";

function renderWithProviders(ui: React.ReactElement, route = "/") {
  return render(
    <AppProviders>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </AppProviders>,
  );
}

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe("My Library document workspace", () => {
  it("searches, filters by upload status and shows the honest pipeline", async () => {
    const user = userEvent.setup();
    const subject = createSubject({ name: "Physics", color_hex: "#2DD4BF" });
    addDocument({
      subject_id: subject.id,
      original_filename: "optics.pdf",
      title: "optics",
      file_type: "pdf",
      file_size_bytes: 2048,
    });
    renderWithProviders(<LibraryPage />);

    expect((await screen.findAllByText("optics.pdf")).length).toBeGreaterThan(0);
    expect(screen.getByText("Uploaded to backend")).toBeInTheDocument();
    expect(screen.getByText("Processing completed")).toBeInTheDocument();
    expect(screen.getAllByText("Not uploaded").length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText("Filter by upload status"), {
      target: { value: "uploaded" },
    });
    expect(await screen.findByText("No documents match these filters")).toBeInTheDocument();
    expect(
      screen.getByText(/No document has been uploaded or processed yet/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect((await screen.findAllByText("optics.pdf")).length).toBeGreaterThan(0);

    await user.type(screen.getByLabelText("Search documents"), "quantum");
    expect(await screen.findByText("No documents match these filters")).toBeInTheDocument();
  });

  it("edits a subject and keeps the new name after remount", async () => {
    const user = userEvent.setup();
    createSubject({ name: "Physics", color_hex: "#2DD4BF" });
    const { unmount } = renderWithProviders(<LibraryPage />);

    await user.click(screen.getByRole("button", { name: "Edit subject Physics" }));
    const nameInput = screen.getByLabelText("Subject name");
    await user.clear(nameInput);
    await user.type(nameInput, "Applied Physics");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("button", { name: "Edit subject Applied Physics" })).toBeInTheDocument();
    expect(window.localStorage.getItem(LOCAL_STORAGE_KEYS.subjects)).toContain("Applied Physics");

    unmount();
    renderWithProviders(<LibraryPage />);
    expect(
      await screen.findByRole("button", { name: "Edit subject Applied Physics" }),
    ).toBeInTheDocument();
  });
});

describe("Learning Studio document intelligence", () => {
  function seedDocument() {
    const subject = createSubject({ name: "Operating Systems", color_hex: "#2DD4BF" });
    return addDocument({
      subject_id: subject.id,
      original_filename: "chapter-5-memory.pdf",
      title: "chapter-5-memory",
      file_type: "pdf",
      file_size_bytes: 4096,
    });
  }

  it("selects a source, saves notes and restores them after remount", async () => {
    const user = userEvent.setup();
    const document = seedDocument();
    const { unmount } = renderWithProviders(
      <LearningStudioPage />,
      `/studio?doc=${document.id}&tool=study-guide`,
    );

    const notes = screen.getByLabelText("Study notes for the selected document");
    expect(notes).toBeEnabled();
    await user.type(notes, "TLB caches page translations.");
    await user.click(screen.getByRole("button", { name: "Save note" }));

    await waitFor(() =>
      expect(window.localStorage.getItem(LOCAL_STORAGE_KEYS.studyNotes)).toContain(
        "TLB caches page translations.",
      ),
    );

    unmount();
    renderWithProviders(<LearningStudioPage />, `/studio?doc=${document.id}`);
    expect(screen.getByLabelText("Study notes for the selected document")).toHaveValue(
      "TLB caches page translations.",
    );
  });

  it("navigates between intelligence tools and keeps ask drafts honest", async () => {
    const user = userEvent.setup();
    const document = seedDocument();
    renderWithProviders(<LearningStudioPage />, `/studio?doc=${document.id}`);

    await user.click(screen.getAllByRole("button", { name: "Smart glossary" })[0]);
    expect(
      await screen.findByRole("heading", { level: 2, name: "Smart glossary" }),
    ).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Ask your PDF" })[0]);
    const question = await screen.findByLabelText(/Ask a question about/);
    await user.type(question, "Why does a TLB miss cost time?");
    await user.click(screen.getByRole("button", { name: "Ask document" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("No question was sent");
    expect(question).toHaveValue("Why does a TLB miss cost time?");
  });

  it("adds, reveals and deletes a manual flashcard for the selected document", async () => {
    const user = userEvent.setup();
    const document = seedDocument();
    renderWithProviders(<LearningStudioPage />, `/studio?doc=${document.id}&tool=flashcards`);

    await user.type(screen.getByLabelText("Card question"), "What is a page fault?");
    await user.type(screen.getByLabelText("Card answer"), "A missing page reference");
    await user.click(screen.getByRole("button", { name: "Add card" }));

    expect(await screen.findByText("What is a page fault?")).toBeInTheDocument();
    expect(window.localStorage.getItem(LOCAL_STORAGE_KEYS.flashcards)).toContain(
      "What is a page fault?",
    );

    await user.click(screen.getByRole("button", { name: "Show answer for What is a page fault?" }));
    expect(screen.getByText("A missing page reference")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete card What is a page fault?" }));
    await waitFor(() =>
      expect(screen.queryByText("What is a page fault?")).not.toBeInTheDocument(),
    );
  });
});

describe("Tutor mode and quiz configuration", () => {
  it("keeps the selected tutor mode after a remount in the same session", async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<TutorPage />);

    await user.click(screen.getByRole("tab", { name: "Concept check" }));
    expect(screen.getByText(/Concept check mode/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Concept check" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    unmount();
    renderWithProviders(<TutorPage />);
    expect(screen.getByText(/Concept check mode/)).toBeInTheDocument();
  });

  it("saves quiz scope and settings locally as a setup, not a generated quiz", async () => {
    const user = userEvent.setup();
    const subject = createSubject({ name: "Databases", color_hex: "#2DD4BF" });
    renderWithProviders(<QuizzesPage />);

    fireEvent.change(screen.getByLabelText("Subject scope"), {
      target: { value: subject.id },
    });
    await user.click(screen.getByLabelText("Show explanations after submission"));
    await user.click(screen.getByRole("button", { name: /Save quiz setup/i }));

    expect(await screen.findByText("1 saved on this device")).toBeInTheDocument();
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEYS.quizDrafts) ?? "";
    expect(raw).toContain(subject.id);
    expect(raw).toContain('"show_explanations":false');
    expect(screen.getByText("Not generated")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate questions" })).toBeDisabled();
  });
});

describe("Dashboard reflects local data", () => {
  it("shows saved documents, the due revision and a data-driven recommendation", () => {
    const subject = createSubject({ name: "Operating Systems", color_hex: "#2DD4BF" });
    addDocument({
      subject_id: subject.id,
      original_filename: "chapter-5-memory.pdf",
      title: "chapter-5-memory",
      file_type: "pdf",
      file_size_bytes: 4096,
    });
    createRevisionTask({ title: "Review TLB and paging", scheduled_for: todayKey() });

    renderWithProviders(<DashboardPage />, "/dashboard");

    expect(screen.getAllByText("chapter-5-memory.pdf").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Review TLB and paging").length).toBeGreaterThan(0);
    expect(screen.getByText(/Write study notes for chapter-5-memory.pdf/)).toBeInTheDocument();
    expect(screen.getByText("After a topic is assessed")).toBeInTheDocument();
    expect(screen.getByText("After a study session")).toBeInTheDocument();
  });
});
