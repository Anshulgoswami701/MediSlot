import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider } from "../../auth/AuthContext";
import { ForgotPasswordPage } from "./ForgotPasswordPage";
import { LoginPage } from "./LoginPage";
import { RegisterPage } from "./RegisterPage";
import { ResetPasswordPage } from "./ResetPasswordPage";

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

function CurrentLocation() {
  const location = useLocation();
  return <output data-testid="current-location">{location.pathname}{location.search}</output>;
}

function AuthRoutes() {
  return (
    <>
      <CurrentLocation />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
        <Route path="/dashboard/:role" element={<p>Dashboard for role</p>} />
      </Routes>
    </>
  );
}

function renderAuth(initialEntry) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <AuthRoutes />
      </AuthProvider>
    </MemoryRouter>,
  );
}

function signedOutResponse(url) {
  if (url === "/api/v1/auth/me") {
    return jsonResponse({ error: { code: "unauthorized", message: "Sign in." } }, 401);
  }
  throw new Error(`Unexpected API request: ${url}`);
}

describe("React authentication pages", () => {
  it("logs in with CSRF and prefers a safe return path over the role dashboard", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({ error: { code: "unauthorized", message: "Sign in." } }, 401));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "login-csrf" }));
      }
      if (url === "/api/v1/auth/login") {
        return Promise.resolve(jsonResponse({
          user: { id: 8, full_name: "Doctor Example", email: "doctor@example.test", role: "doctor" },
          redirect_url: "/dashboard/doctor",
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAuth("/login?next=%2Fdashboard%2Fpatient%3Ftab%3Dupcoming");

    await user.type(screen.getByLabelText("Email address"), "doctor@example.test");
    await user.type(screen.getByLabelText("Password"), "legacy-short");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Dashboard for role")).toBeInTheDocument();
    expect(screen.getByTestId("current-location")).toHaveTextContent(
      "/dashboard/patient?tab=upcoming",
    );
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.calls[2][1].headers.get("X-CSRF-Token")).toBe("login-csrf");
      expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({
        email: "doctor@example.test",
        password: "legacy-short",
      });
    });
  });

  it("rejects an external next URL and uses the backend role redirect", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({ error: { code: "unauthorized" } }, 401));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "csrf" }));
      }
      if (url === "/api/v1/auth/login") {
        return Promise.resolve(jsonResponse({
          user: { id: 9, full_name: "Patient Example", email: "patient@example.test", role: "patient" },
          redirect_url: "/dashboard/patient",
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));
    renderAuth("/login?next=https%3A%2F%2Fevil.example%2Fsteal");

    await user.type(screen.getByLabelText("Email address"), "patient@example.test");
    await user.type(screen.getByLabelText("Password"), "patient-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByTestId("current-location")).toHaveTextContent("/dashboard/patient");
    expect(screen.getByTestId("current-location")).not.toHaveTextContent("evil.example");
  });

  it("shows a sign-in error without navigating when credentials are rejected", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({ error: { code: "unauthorized" } }, 401));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "csrf" }));
      }
      return Promise.resolve(jsonResponse({
        error: { code: "invalid_credentials", message: "Email or password is incorrect." },
      }, 401));
    }));
    renderAuth("/login");

    await user.type(screen.getByLabelText("Email address"), "unknown@example.test");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
    expect(screen.getByTestId("current-location")).toHaveTextContent("/login");
  });

  it("registers a patient with CSRF and returns to sign in with registration feedback", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/auth/me") return Promise.resolve(signedOutResponse(url));
      if (url === "/api/v1/auth/csrf") return Promise.resolve(jsonResponse({ csrf_token: "register-csrf" }));
      if (url === "/api/v1/auth/register") {
        return Promise.resolve(jsonResponse({
          user: { id: 12, full_name: "Asha Patient", email: "asha@example.test", role: "patient" },
        }, 201));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAuth("/register?next=%2Fdashboard%2Fpatient%3Ftab%3Dfuture");

    await user.type(screen.getByLabelText("Full name"), "Asha Patient");
    await user.type(screen.getByLabelText("Email address"), "asha@example.test");
    await user.type(screen.getByLabelText("Phone (optional)"), "555-0101");
    await user.type(screen.getByLabelText("Password"), "AshaStrong123");
    await user.click(screen.getByRole("button", { name: "Create patient account" }));

    expect(await screen.findByText("Your patient account is ready. Sign in to continue.")).toBeInTheDocument();
    expect(screen.getByTestId("current-location")).toHaveTextContent(
      "/login?registered=1&next=%2Fdashboard%2Fpatient%3Ftab%3Dfuture",
    );
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({
      full_name: "Asha Patient",
      email: "asha@example.test",
      phone: "555-0101",
      password: "AshaStrong123",
    });
    expect(fetchMock.mock.calls[2][1].headers.get("X-CSRF-Token")).toBe("register-csrf");
  });

  it("shows registration field validation returned by Flask", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/auth/me") return Promise.resolve(signedOutResponse(url));
      if (url === "/api/v1/auth/csrf") return Promise.resolve(jsonResponse({ csrf_token: "csrf" }));
      return Promise.resolve(jsonResponse({
        error: {
          code: "email_already_registered",
          message: "An account with this email already exists.",
          fields: { email: "Use a different email address or sign in." },
        },
      }, 409));
    }));
    renderAuth("/register");

    await user.type(screen.getByLabelText("Full name"), "Asha Patient");
    await user.type(screen.getByLabelText("Email address"), "asha@example.test");
    await user.type(screen.getByLabelText("Password"), "AshaStrong123");
    await user.click(screen.getByRole("button", { name: "Create patient account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("An account with this email already exists.");
    expect(screen.getByText("Use a different email address or sign in.")).toBeInTheDocument();
  });

  it("shows the generic password reset confirmation and configured-service errors", async () => {
    const user = userEvent.setup();
    let response = jsonResponse({
      message: "If an active account uses that email, a password reset link will be sent.",
    });
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/auth/me") return Promise.resolve(signedOutResponse(url));
      if (url === "/api/v1/auth/csrf") return Promise.resolve(jsonResponse({ csrf_token: "csrf" }));
      return Promise.resolve(response);
    }));
    renderAuth("/forgot-password");

    await user.type(screen.getByLabelText("Email address"), "person@example.test");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByText(
      "If an active account uses that email, a password reset link will be sent.",
    )).toBeInTheDocument();

    cleanup();
    response = jsonResponse({
      error: {
        code: "password_reset_unavailable",
        message: "Password reset email is not configured. Contact the clinic for help.",
      },
    }, 503);
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/auth/me") return Promise.resolve(signedOutResponse(url));
      if (url === "/api/v1/auth/csrf") return Promise.resolve(jsonResponse({ csrf_token: "csrf" }));
      return Promise.resolve(response);
    }));
    renderAuth("/forgot-password");

    await user.type(screen.getByLabelText("Email address"), "person@example.test");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Contact the clinic for help.");
  });

  it("confirms a reset token and displays an invalid-link recovery state", async () => {
    const user = userEvent.setup();
    let invalid = false;
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({ error: { code: "unauthorized" } }, 401));
      }
      if (url === "/api/v1/auth/password-reset/validate?token=signed-reset-token") {
        return Promise.resolve(jsonResponse({ valid: true }));
      }
      if (url === "/api/v1/auth/csrf") return Promise.resolve(jsonResponse({ csrf_token: "csrf" }));
      if (url === "/api/v1/auth/password-reset/confirm") {
        if (invalid) {
          return Promise.resolve(jsonResponse({
            error: { code: "invalid_reset_link", message: "This reset link is invalid or expired. Request a new one." },
          }, 400));
        }
        return Promise.resolve(jsonResponse({ message: "Password updated. You can now sign in." }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAuth("/reset-password/signed-reset-token");

    await user.type(await screen.findByLabelText("New password"), "NewStrong12345");
    await user.click(screen.getByRole("button", { name: "Update password" }));
    expect(await screen.findByText("Sign in with your new password")).toBeInTheDocument();
    const resetRequest = fetchMock.mock.calls.find(([url]) => url === "/api/v1/auth/password-reset/confirm");
    expect(JSON.parse(resetRequest[1].body)).toEqual({
      token: "signed-reset-token",
      password: "NewStrong12345",
    });

    cleanup();
    invalid = true;
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({ error: { code: "unauthorized" } }, 401));
      }
      if (url === "/api/v1/auth/password-reset/validate?token=expired-token") {
        return Promise.resolve(jsonResponse({ valid: true }));
      }
      if (url === "/api/v1/auth/csrf") return Promise.resolve(jsonResponse({ csrf_token: "csrf" }));
      return Promise.resolve(jsonResponse({
        error: { code: "invalid_reset_link", message: "This reset link is invalid or expired. Request a new one." },
      }, 400));
    }));
    renderAuth("/reset-password/expired-token");

    await user.type(await screen.findByLabelText("New password"), "NewStrong12345");
    await user.click(screen.getByRole("button", { name: "Update password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This reset link is invalid or expired.");
    expect(screen.getByRole("link", { name: "Request another reset link" })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
  });

  it("rejects an invalid reset link before showing the password form", async () => {
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({ error: { code: "unauthorized" } }, 401));
      }
      if (url === "/api/v1/auth/password-reset/validate?token=expired-token") {
        return Promise.resolve(jsonResponse({ valid: false }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));
    renderAuth("/reset-password/expired-token");

    expect(await screen.findByRole("alert")).toHaveTextContent("This reset link is invalid or expired.");
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request another reset link" })).toBeInTheDocument();
  });
});
