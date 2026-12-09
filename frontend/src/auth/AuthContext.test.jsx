import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { ProtectedRoute } from "../app/ProtectedRoute";
import { DashboardLayout } from "../components/DashboardLayout";
import { PublicLayout } from "../components/PublicLayout";
import { AUTH_EXPIRED_EVENT } from "../lib/api";
import { AuthProvider, useAuth } from "./AuthContext";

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

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

function LoginTrigger() {
  const auth = useAuth();
  return (
    <>
      <p data-testid="auth-state">{auth.status}:{auth.user?.full_name || ""}</p>
      <button onClick={() => auth.login({ email: "patient@example.test", password: "A123" })}>
        Complete login
      </button>
    </>
  );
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

  it("returns a protected page to login when an API request reports an expired session", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      jsonResponse({
        user: { id: 1, full_name: "Admin Example", email: "admin@example.test", role: "admin" },
      }),
    ));

    render(<GuardHarness roles={["admin"]} />);
    expect(await screen.findByText("Protected dashboard")).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    });
    expect(await screen.findByText("Login return path: /dashboard/admin")).toBeInTheDocument();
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

  it("does not let a late session check overwrite a successful login", async () => {
    const user = userEvent.setup();
    let resolveSessionCheck;
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return new Promise((resolve) => {
          resolveSessionCheck = resolve;
        });
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "csrf-value" }));
      }
      if (url === "/api/v1/auth/login") {
        return Promise.resolve(jsonResponse({
          user: {
            id: 5,
            full_name: "Patient Example",
            email: "patient@example.test",
            role: "patient",
          },
          redirect_url: "/dashboard/patient",
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));

    render(
      <AuthProvider>
        <LoginTrigger />
      </AuthProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Complete login" }));
    expect(await screen.findByTestId("auth-state")).toHaveTextContent("authenticated:Patient Example");

    await act(async () => {
      resolveSessionCheck(jsonResponse({ error: { code: "unauthorized" } }, 401));
    });
    expect(screen.getByTestId("auth-state")).toHaveTextContent("authenticated:Patient Example");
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
          <>
            <CurrentPath />
            <PublicLayout><h1>Page content</h1></PublicLayout>
          </>
        </AuthProvider>
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByTestId("current-path")).toHaveTextContent("/login");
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
