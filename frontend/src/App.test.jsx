import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import App from "./App";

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

describe("App routes", () => {
  it("renders the React doctor search page with Flask data", async () => {
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({ error: { code: "unauthorized", message: "Sign in." } }, 401));
      }
      if (url === "/api/v1/specialties") {
        return Promise.resolve(jsonResponse({ specialties: [{ id: 1, name: "Cardiology" }] }));
      }
      return Promise.resolve(jsonResponse({
        doctors: [{
          id: 17,
          full_name: "Dr. Asha Example",
          specialty_name: "Cardiology",
          bio: "Patient-focused cardiology care.",
          consultation_fee: "500.00",
          appointment_duration_minutes: 30,
        }],
        pagination: { page: 1, pages: 1, total: 1, has_next: false },
      }));
    }));

    render(
      <MemoryRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "Find the right doctor for you." })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Dr. Asha Example" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View profile and times" })).toHaveAttribute("href", "/doctors/17");
  });
});
