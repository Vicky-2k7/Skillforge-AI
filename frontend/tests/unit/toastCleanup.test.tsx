import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "@/components/common/NotificationToast";
import { ToastProvider, useToast } from "@/hooks/useToast";

function ToastTrigger() {
  const { toast } = useToast();
  return <button onClick={() => toast({ title: "Saved", variant: "success" })}>Show toast</button>;
}

describe("toast timer cleanup", () => {
  afterEach(() => vi.useRealTimers());

  it("clears pending toast timers when the provider unmounts", () => {
    vi.useFakeTimers();
    const { unmount } = render(
      <ToastProvider>
        <ToastTrigger />
        <Toaster />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Show toast" }));
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
    expect(vi.getTimerCount()).toBe(1);

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the timer when a toast is dismissed", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <ToastTrigger />
        <Toaster />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Show toast" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(vi.getTimerCount()).toBe(0);
  });
});
