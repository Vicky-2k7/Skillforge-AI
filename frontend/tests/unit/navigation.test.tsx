import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders } from "@/app/providers";
import { AppRoutes } from "@/app/router";

function renderApp(initialRoute = "/dashboard") {
  return render(
    <AppProviders>
      <MemoryRouter initialEntries={[initialRoute]}>
        <AppRoutes />
      </MemoryRouter>
    </AppProviders>,
  );
}

describe("SkillForge AI navigation & all 9 modules", () => {
  it("renders all 9 modules and keeps dashboard metrics in an honest empty state", () => {
    renderApp("/dashboard");

    const expectedLinks = [
      "Dashboard",
      "My Library",
      "Learning Studio",
      "Socratic AI Tutor",
      "Adaptive Quizzes",
      "Learning Analytics",
      "Weakness Detection",
      "Revision Planner",
      "Profile & Settings",
    ];

    for (const label of expectedLinks) {
      expect(screen.getByRole("link", { name: label })).toBeInTheDocument();
    }

    expect(screen.getByText("After a topic is assessed")).toBeInTheDocument();
    expect(screen.getByText("After a study session")).toBeInTheDocument();
  });

  it("navigates across modules cleanly", async () => {
    const user = userEvent.setup();
    renderApp("/dashboard");

    await user.click(screen.getByRole("link", { name: "My Library" }));
    expect(screen.getByText("Add study material")).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Weakness Detection" }));
    expect(screen.getByText("Topics to revisit")).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Profile & Settings" }));
    expect(screen.getByText("Learner profile")).toBeInTheDocument();
  });
});
