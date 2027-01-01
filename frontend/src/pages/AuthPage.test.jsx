import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AuthPage from "./AuthPage.jsx";

afterEach(cleanup);

describe("AuthPage", () => {
  it("submits a login using the entered credentials", async () => {
    const onAuthenticate = vi.fn().mockResolvedValue(undefined);
    render(
      <AuthPage
        onAuthenticate={onAuthenticate}
        busy={false}
        error=""
        clearError={() => {}}
      />,
    );

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "analyst@example.test" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "synthetic-password-123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /sign in securely/i }));

    await waitFor(() => {
      expect(onAuthenticate).toHaveBeenCalledWith(
        "login",
        "analyst@example.test",
        "synthetic-password-123",
      );
    });
  });

  it("switches to registration and displays backend errors", async () => {
    const clearError = vi.fn();
    render(
      <AuthPage
        onAuthenticate={vi.fn()}
        busy={false}
        error="An account with this email already exists."
        clearError={clearError}
      />,
    );

    const tabs = within(screen.getByRole("tablist"));
    fireEvent.click(tabs.getByRole("button", { name: "Create account" }));

    expect(clearError).toHaveBeenCalledOnce();
    expect(screen.getByRole("heading", { name: "Create your workspace" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(
      "An account with this email already exists.",
    );
  });
});
