import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ProtectedRoute } from "../app/ProtectedRoute";
import { DashboardLayout } from "../components/DashboardLayout";
import { PublicLayout } from "../components/PublicLayout";
import { AuthProvider } from "./AuthContext";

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

function GuardHarness({ roles }) {
  return (
    <MemoryRouter initialEntries={["/dashboard/admin?tab=today"]}>
      <AuthProvider>
        <Routes>
          <Route
            path="/dashboard/admin"
            element={(
              <ProtectedRoute roles={roles}>
                <p>Protected dashboard</p>
              </ProtectedRoute>
            )}
          />
          <Route path="/login" element={<LoginLocation />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  );
}

function LoginLocation() {
  const location = useLocation();
  return <p>Login return path: {location.state?.from?.pathname}</p>;
}

describe("AuthProvider and ProtectedRoute", () => {
  it("redirects signed-out users to login while preserving the original path", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      jsonResponse({ error: { code: "unauthorized", message: "Sign in." } }, 401),
    ));

    render(<GuardHarness roles={["admin"]} />);

    expect(await screen.findByText("Login return path: /dashboard/admin")).toBeInTheDocument();
  });

  it("blocks an authenticated user with the wrong role", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      jsonResponse({
        user: { id: 1, full_name: "Patient Example", email: "patient@example.test", role: "patient" },
      }),
    ));

    render(<GuardHarness roles={["admin"]} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Access denied");
    expect(screen.queryByText("Protected dashboard")).not.toBeInTheDocument();
  });

  it("renders protected content for an allowed role", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      jsonResponse({
        user: { id: 2, full_name: "Admin Example", email: "admin@example.test", role: "admin" },
      }),
    ));

    render(<GuardHarness roles={["admin"]} />);

    expect(await screen.findByText("Protected dashboard")).toBeInTheDocument();
  });

  it("logs out through the CSRF-protected API and updates the shared header", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        user: { id: 3, full_name: "Admin Example", email: "admin@example.test", role: "admin" },
      }))
      .mockResolvedValueOnce(jsonResponse({ csrf_token: "csrf-value" }))
      .mockResolvedValueOnce(jsonResponse({ message: "Signed out successfully." }));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter>
        <AuthProvider>
          <PublicLayout><h1>Page content</h1></PublicLayout>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("link", { name: "Sign in" })).toBeInTheDocument();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.calls[2][1].headers.get("X-CSRF-Token")).toBe("csrf-value");
    });
  });

  it("shows role-specific dashboard navigation and an accessible mobile menu control", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      jsonResponse({
        user: { id: 4, full_name: "Doctor Example", email: "doctor@example.test", role: "doctor" },
      }),
    ));

    render(
      <MemoryRouter initialEntries={["/dashboard/doctor"]}>
        <AuthProvider>
          <DashboardLayout title="Doctor appointments"><p>Schedule</p></DashboardLayout>
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Doctor appointments" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Dashboard" })).toHaveTextContent("Appointments");
    const menuButton = screen.getByRole("button", { name: "Menu" });
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    await user.click(menuButton);
    expect(screen.getByRole("button", { name: "Close menu" })).toHaveAttribute("aria-expanded", "true");
  });
});
