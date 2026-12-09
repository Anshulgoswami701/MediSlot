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

  it("renders the patient appointments dashboard for a patient session", async () => {
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({
          user: { id: 8, full_name: "Patient Example", email: "patient@example.test", role: "patient" },
        }));
      }
      if (url === "/api/v1/appointments?period=upcoming&page=1") {
        return Promise.resolve(jsonResponse({
          appointments: [],
          period: "upcoming",
          timezone: "Asia/Kolkata",
          pagination: { page: 1, pages: 0, total: 0, per_page: 20, has_next: false },
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <MemoryRouter initialEntries={["/dashboard/patient"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "My appointments", level: 1 })).toBeInTheDocument();
    expect(await screen.findByText("You have no upcoming appointments.")).toBeInTheDocument();
    expect(screen.getByText("Patient Example · patient")).toBeInTheDocument();
  });

  it("blocks non-patient roles without requesting patient appointments", async () => {
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({
          user: { id: 4, full_name: "Doctor Example", email: "doctor@example.test", role: "doctor" },
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <MemoryRouter initialEntries={["/dashboard/patient"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Your account does not have permission");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("renders the doctor appointments dashboard only for a doctor session", async () => {
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({
          user: { id: 8, full_name: "Doctor Example", email: "doctor@example.test", role: "doctor" },
        }));
      }
      if (url.startsWith("/api/v1/doctor/appointments?")) {
        return Promise.resolve(jsonResponse({
          appointments: [],
          date: "2026-12-09",
          status: null,
          timezone: "Asia/Kolkata",
          pagination: { page: 1, pages: 0, total: 0, per_page: 20, has_next: false },
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <MemoryRouter initialEntries={["/dashboard/doctor"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Doctor appointments", level: 1 })).toBeInTheDocument();
    expect(await screen.findByText("No appointments on this date.")).toBeInTheDocument();
    expect(screen.getByText("Doctor Example · doctor")).toBeInTheDocument();
  });

  it("blocks non-doctors without requesting doctor appointments", async () => {
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({
          user: { id: 8, full_name: "Patient Example", email: "patient@example.test", role: "patient" },
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <MemoryRouter initialEntries={["/dashboard/doctor"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Your account does not have permission");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("renders the admin dashboard and report only for an admin session", async () => {
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({
          user: { id: 9, full_name: "Admin Example", email: "admin@example.test", role: "admin" },
        }));
      }
      if (url === "/api/v1/admin/reports/appointments") {
        return Promise.resolve(jsonResponse({
          totals: { total: 0, booked: 0, cancelled: 0, completed: 0, no_show: 0 },
          by_doctor: [],
          by_date: [],
          from_date: "2026-11-09",
          to_date: "2026-12-09",
          timezone: "Asia/Kolkata",
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <MemoryRouter initialEntries={["/dashboard/admin"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("heading", { name: "Admin dashboard", level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Appointment report", level: 2 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage doctors" })).toHaveAttribute(
      "href",
      "/dashboard/admin/doctors",
    );
    expect(screen.getByText("No appointment activity in this period.")).toBeInTheDocument();
  });

  it("protects the admin availability route from non-admin roles", async () => {
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({
          user: { id: 8, full_name: "Doctor Example", email: "doctor@example.test", role: "doctor" },
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <MemoryRouter initialEntries={["/dashboard/admin/doctors/3/availability"]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Your account does not have permission");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
