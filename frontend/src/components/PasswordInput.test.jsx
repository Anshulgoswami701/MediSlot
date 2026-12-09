import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PasswordInput } from "./PasswordInput";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PasswordInput", () => {
  it("preserves show/hide behavior and secure password suggestions", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(
      <PasswordInput
        allowSuggestion
        label="New password"
        onValueChange={onValueChange}
      />,
    );

    const input = screen.getByLabelText("New password");
    expect(input).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Suggest strong password" }));

    const suggested = onValueChange.mock.calls[0][0];
    expect(suggested).toMatch(/^[A-Za-z0-9]{16}$/);
    expect(suggested).toMatch(/[A-Z]/);
    expect(suggested).toMatch(/[a-z]/);
    expect(suggested).toMatch(/[0-9]/);
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveValue(suggested);
    expect(screen.getByRole("status")).toHaveTextContent("Copy or save it");

    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(input).toHaveAttribute("type", "password");
  });
});
