import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders } from "@/app/providers";
import { LoginPage } from "@/features/auth/LoginPage";
import { QuizzesPage } from "@/features/quizzes/QuizzesPage";
import { SettingsPage } from "@/features/settings/SettingsPage";

describe("Form validation across Auth, Quizzes, and Settings", () => {
  it("validates LoginPage email and password constraints", async () => {
    const user = userEvent.setup();
    render(
      <AppProviders>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AppProviders>,
    );

    await user.type(screen.getByLabelText("Email"), "not-an-email");
    await user.type(screen.getByLabelText("Password"), "123");
    await user.click(screen.getByRole("button", { name: "Sign In" }));

    expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();
    expect(screen.getByText("Password must be at least 8 characters.")).toBeInTheDocument();
  });

  it("validates SettingsPage profile and goal bounds", async () => {
    const user = userEvent.setup();
    render(
      <AppProviders>
        <SettingsPage />
      </AppProviders>,
    );

    const goalInput = screen.getByLabelText("Daily study goal (minutes)");
    await user.clear(goalInput);
    await user.type(goalInput, "2");
    await user.click(screen.getByRole("button", { name: /Validate preferences/i }));

    expect(await screen.findByText("Full name must be at least 2 characters.")).toBeInTheDocument();
    expect(screen.getByText("Minimum daily goal is 5 minutes.")).toBeInTheDocument();
  });

  it("validates QuizzesPage max question count", async () => {
    const user = userEvent.setup();
    render(
      <AppProviders>
        <MemoryRouter>
          <QuizzesPage />
        </MemoryRouter>
      </AppProviders>,
    );

    const countInput = screen.getByLabelText("Number of questions");
    await user.clear(countInput);
    await user.type(countInput, "99");
    await user.click(screen.getByRole("button", { name: /Validate quiz setup/i }));

    expect(await screen.findByText("Maximum 50 questions per quiz.")).toBeInTheDocument();
  });
});
