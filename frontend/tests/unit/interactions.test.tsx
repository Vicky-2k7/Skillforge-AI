import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AppProviders } from "@/app/providers";
import { LibraryPage } from "@/features/library/LibraryPage";
import { RevisionPage } from "@/features/revision/RevisionPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { TutorPage } from "@/features/tutor/TutorPage";
import { LOCAL_STORAGE_KEYS } from "@/services/localWorkspace";

function renderWithProviders(ui: React.ReactElement, route = "/") {
  return render(
    <AppProviders>
      <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
    </AppProviders>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

describe("Library local interactions", () => {
  it("creates a subject and lists a validated file on this device", async () => {
    const user = userEvent.setup({ applyAccept: false });
    renderWithProviders(<LibraryPage />);

    expect(screen.getByText("No subjects yet")).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: /New subject/ })[0]);
    await user.type(screen.getByLabelText("Subject name"), "Operating Systems");
    await user.click(screen.getByRole("button", { name: "Save subject" }));

    expect((await screen.findAllByText("Operating Systems")).length).toBeGreaterThan(0);
    expect(screen.getByText("1 saved")).toBeInTheDocument();

    const file = new File(["%PDF-1.4 test"], "lecture-1.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Select study material file"), file);

    expect((await screen.findAllByText("lecture-1.pdf")).length).toBeGreaterThan(1);
    expect(screen.getAllByText("Not uploaded").length).toBeGreaterThan(0);
    expect(screen.getByText("1 saved in this browser")).toBeInTheDocument();
    expect(window.localStorage.getItem(LOCAL_STORAGE_KEYS.documents)).toContain("lecture-1.pdf");
  });

  it("rejects a duplicate subject name", async () => {
    const user = userEvent.setup();
    renderWithProviders(<LibraryPage />);

    for (const attempt of ["Physics", "Physics"]) {
      await user.click(screen.getAllByRole("button", { name: /New subject/ })[0]);
      await user.type(screen.getByLabelText("Subject name"), attempt);
      await user.click(screen.getByRole("button", { name: "Save subject" }));
    }

    expect(await screen.findByText(/already have a subject named "Physics"/)).toBeInTheDocument();
    expect(window.localStorage.getItem(LOCAL_STORAGE_KEYS.subjects)?.match(/Physics/g)).toHaveLength(1);
  });
});

describe("Revision planner local interactions", () => {
  it("saves, filters, completes and deletes a revision task", async () => {
    const user = userEvent.setup();
    renderWithProviders(<RevisionPage />);

    await user.click(screen.getAllByRole("button", { name: /Schedule revision/ })[0]);
    await user.type(screen.getByLabelText("Revision title"), "Review paging");
    fireEvent.change(screen.getByLabelText("Scheduled date"), { target: { value: "2030-01-15" } });
    await user.click(screen.getByRole("button", { name: "Save revision" }));

    expect(await screen.findByText("Review paging")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Upcoming \(1\)/ })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Complete" }));
    expect(await screen.findByRole("tab", { name: /Completed \(1\)/ })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /Completed \(1\)/ }));
    expect(await screen.findByText("completed")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete revision Review paging" }));
    await user.click(screen.getByRole("button", { name: "Delete revision" }));
    expect(await screen.findByRole("tab", { name: /Completed \(0\)/ })).toBeInTheDocument();
  });

  it("moves between calendar months", async () => {
    const user = userEvent.setup();
    renderWithProviders(<RevisionPage />);

    await user.click(screen.getByRole("tab", { name: /Calendar/ }));
    const monthBefore = screen.getByRole("heading", { level: 3 }).textContent;

    await user.click(screen.getByRole("button", { name: "Next month" }));
    expect(screen.getByRole("heading", { level: 3 }).textContent).not.toBe(monthBefore);
  });
});

describe("Settings persistence", () => {
  it("saves preferences in this browser and restores them", async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<SettingsPage />);

    await user.clear(screen.getByLabelText("Full name"));
    await user.type(screen.getByLabelText("Full name"), "Vignesh Akula");
    await user.click(screen.getByRole("button", { name: /Save preferences/i }));

    expect(await screen.findByText("Preferences saved on this device")).toBeInTheDocument();
    expect(window.localStorage.getItem(LOCAL_STORAGE_KEYS.preferences)).toContain("Vignesh Akula");

    unmount();
    renderWithProviders(<SettingsPage />);
    expect(await screen.findByDisplayValue("Vignesh Akula")).toBeInTheDocument();
  });
});

describe("Tutor honest state", () => {
  it("keeps send disabled for an empty prompt and states that nothing was sent", async () => {
    const user = userEvent.setup();
    renderWithProviders(<TutorPage />);

    const send = screen.getByRole("button", { name: "Send prompt" });
    expect(send).toBeDisabled();

    await user.type(screen.getByLabelText("Your question or reasoning"), "Why does a TLB miss hurt?");
    expect(send).toBeEnabled();
    await user.click(send);

    expect(await screen.findByRole("alert")).toHaveTextContent("No message was sent");
    expect(screen.getByLabelText("Your question or reasoning")).toHaveValue(
      "Why does a TLB miss hurt?",
    );
  });
});
