import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "./auth/AuthContext";
import App from "./App";
import { MemoryRouter } from "react-router-dom";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
  };
}

describe("App", () => {
  it("renders the migration shell and reports backend and session state", async () => {
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({ error: { code: "unauthorized", message: "Sign in." } }, 401));
      }
      return Promise.resolve(jsonResponse({ status: "ok" }));
    }));

    render(
      <MemoryRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "React foundation is ready" })).toBeInTheDocument();
    expect(await screen.findByText("API status: ok")).toBeInTheDocument();
    expect(await screen.findByText("You are not signed in.")).toBeInTheDocument();
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(
      "/api/v1/auth/me",
      expect.objectContaining({ credentials: "same-origin" }),
    ));
  });
});
