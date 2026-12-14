import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AnalyticsChart } from "@/components/common/AnalyticsChart";
import { QuizQuestionCard } from "@/components/common/QuizQuestionCard";
import { EmptyState, ErrorState, LoadingState } from "@/components/common/StateViews";
import { UploadInterface } from "@/components/common/UploadInterface";

describe("Reusable shared components", () => {
  it("validates files in UploadInterface and rejects unsupported extensions", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const onValid = vi.fn();

    render(<UploadInterface onFileValidated={onValid} />);
    const input = screen.getByLabelText("Select study material file");

    const badFile = new File(["bad"], "script.sh", { type: "application/x-sh" });
    await user.upload(input, badFile);
    expect(screen.getByRole("alert")).toHaveTextContent("Unsupported file extension");
    expect(onValid).not.toHaveBeenCalled();

    const goodFile = new File(["%PDF-1.4 test"], "lecture.pdf", { type: "application/pdf" });
    await user.upload(input, goodFile);
    expect(screen.getByText("lecture.pdf")).toBeInTheDocument();
    expect(onValid).toHaveBeenCalledWith(goodFile);
  });

  it("renders MCQ options in QuizQuestionCard and fires selection handler", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <QuizQuestionCard
        question={{
          id: "q1",
          quiz_set_id: "qs1",
          question_index: 0,
          question_type: "mcq",
          difficulty: "medium",
          prompt: "What happens on a TLB miss?",
          options: [
            { id: "A", text: "Page table lookup occurs" },
            { id: "B", text: "CPU halts permanently" },
          ],
          source_page_numbers: [14],
        }}
        value=""
        onChange={onChange}
      />,
    );

    await user.click(screen.getByText("Page table lookup occurs"));
    expect(onChange).toHaveBeenCalledWith("A");
    expect(screen.getByText("Sources: p. 14")).toBeInTheDocument();
  });

  it("renders empty state in AnalyticsChart when points array is empty", () => {
    render(<AnalyticsChart points={[]} />);
    expect(screen.getByText("No recorded performance data yet")).toBeInTheDocument();
  });

  it("renders LoadingState, EmptyState, and triggers ErrorState retry", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    const { rerender } = render(<LoadingState rows={2} />);
    expect(screen.getByRole("status")).toBeInTheDocument();

    rerender(<EmptyState title="Nothing yet" description="Upload a file." />);
    expect(screen.getByText("Nothing yet")).toBeInTheDocument();

    rerender(<ErrorState message="Failed to fetch" onRetry={onRetry} />);
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
