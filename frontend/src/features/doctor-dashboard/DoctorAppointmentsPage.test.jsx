import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { DoctorAppointmentsPage } from "./DoctorAppointmentsPage";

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

function doctorAppointment(overrides = {}) {
  return {
    id: 21,
    patient_id: 42,
    patient_name: "Patient Example",
    patient_phone: "+91 98765 43210",
    doctor_id: 3,
    start_at: "2026-12-08T09:00+05:30",
    end_at: "2026-12-08T09:30+05:30",
    status: "booked",
    reason: "Annual checkup",
    duration_minutes: 30,
    consultation_fee: "500.00",
    ...overrides,
  };
}

function listResponse(appointments, { date = "2026-12-08", page = 1, pages = 1, total = appointments.length, status = null } = {}) {
  return {
    appointments,
    date,
    status,
    timezone: "Asia/Kolkata",
    pagination: { page, per_page: 20, total, pages, has_next: page < pages },
  };
}

function CurrentLocation() {
  const location = useLocation();
  return <output data-testid="current-location">{location.search}</output>;
}

function renderDashboard(entry = "/dashboard/doctor") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/dashboard/doctor"
          element={(
            <>
              <CurrentLocation />
              <DoctorAppointmentsPage />
            </>
          )}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("DoctorAppointmentsPage", () => {
  it("uses the API clinic date by default and shows scoped patient details", async () => {
    const fetchMock = vi.fn((url) => {
      expect(url).toMatch(/^\/api\/v1\/doctor\/appointments\?/);
      return Promise.resolve(jsonResponse(listResponse([doctorAppointment()])));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderDashboard();

    expect(await screen.findByRole("heading", { name: "Patient Example" })).toBeInTheDocument();
    expect(screen.getByText("+91 98765 43210")).toBeInTheDocument();
    expect(screen.getByText("Annual checkup")).toBeInTheDocument();
    expect(screen.getByText("Booked", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText(/Times are shown in Asia\/Kolkata/)).toBeInTheDocument();
    await waitFor(() => {
      expect(new URLSearchParams(screen.getByTestId("current-location").textContent).get("date"))
        .toBe("2026-12-08");
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/doctor/appointments?page=1",
      expect.objectContaining({ credentials: "same-origin" }),
    );
  });

  it("preserves date and status filters while paginating", async () => {
    const user = userEvent.setup();
    const requests = [];
    vi.stubGlobal("fetch", vi.fn((url) => {
      requests.push(url);
      const requestUrl = new URL(url, "http://localhost");
      const page = Number(requestUrl.searchParams.get("page"));
      const status = requestUrl.searchParams.get("status");
      return Promise.resolve(jsonResponse(listResponse(
        [doctorAppointment({ status: status || "booked" })],
        { page, pages: 2, total: 21, status },
      )));
    }));
    renderDashboard("/dashboard/doctor?date=2026-12-08");
    await screen.findByRole("heading", { name: "Patient Example" });

    await user.click(screen.getByRole("button", { name: "Booked" }));
    await waitFor(() => {
      const params = new URLSearchParams(screen.getByTestId("current-location").textContent);
      expect(params.get("status")).toBe("booked");
      expect(params.get("page")).toBe("1");
    });
    await user.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => {
      const params = new URLSearchParams(screen.getByTestId("current-location").textContent);
      expect(params.get("status")).toBe("booked");
      expect(params.get("page")).toBe("2");
    });
    expect(requests).toContain("/api/v1/doctor/appointments?date=2026-12-08&status=booked&page=2");
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
  });

  it("filters by a selected date and resets pagination", async () => {
    const user = userEvent.setup();
    const requests = [];
    vi.stubGlobal("fetch", vi.fn((url) => {
      requests.push(url);
      const requestUrl = new URL(url, "http://localhost");
      const date = requestUrl.searchParams.get("date") || "2026-12-08";
      const page = Number(requestUrl.searchParams.get("page"));
      return Promise.resolve(jsonResponse(listResponse(
        [doctorAppointment({ start_at: `${date}T09:00+05:30` })],
        { date, page },
      )));
    }));
    renderDashboard("/dashboard/doctor?date=2026-12-08&page=3");

    await screen.findByRole("heading", { name: "Patient Example" });
    fireEvent.change(screen.getByLabelText("Appointment date"), {
      target: { value: "2026-12-09" },
    });
    await user.click(screen.getByRole("button", { name: "Show appointments" }));

    await waitFor(() => {
      const params = new URLSearchParams(screen.getByTestId("current-location").textContent);
      expect(params.get("date")).toBe("2026-12-09");
      expect(params.get("page")).toBe("1");
    });
    expect(requests).toContain("/api/v1/doctor/appointments?date=2026-12-09&page=1");
  });

  it("does not offer completion actions before a booked appointment starts", async () => {
    const futureStart = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const selectedDate = futureStart.slice(0, 10);
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === `/api/v1/doctor/appointments?date=${selectedDate}&page=1`) {
        return Promise.resolve(jsonResponse(listResponse([
          doctorAppointment({ start_at: futureStart }),
        ], { date: selectedDate })));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));
    renderDashboard(`/dashboard/doctor?date=${selectedDate}`);

    expect(await screen.findByRole("heading", { name: "Patient Example" })).toBeInTheDocument();
    expect(screen.getByText("Status updates are available after the appointment starts.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark completed" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark no-show" })).not.toBeInTheDocument();
  });

  it("ignores an older appointment response after the selected date changes", async () => {
    const user = userEvent.setup();
    let resolveOldDate;
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/doctor/appointments?date=2026-12-08&page=1") {
        return new Promise((resolve) => {
          resolveOldDate = resolve;
        });
      }
      if (url === "/api/v1/doctor/appointments?date=2026-12-09&page=1") {
        return Promise.resolve(jsonResponse(listResponse([
          doctorAppointment({
            patient_name: "New Date Patient",
            start_at: "2026-12-09T09:00+05:30",
          }),
        ], { date: "2026-12-09" })));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));
    renderDashboard("/dashboard/doctor?date=2026-12-08");
    await waitFor(() => expect(resolveOldDate).toBeTypeOf("function"));

    fireEvent.change(screen.getByLabelText("Appointment date"), {
      target: { value: "2026-12-09" },
    });
    await user.click(screen.getByRole("button", { name: "Show appointments" }));
    expect(await screen.findByRole("heading", { name: "New Date Patient" })).toBeInTheDocument();

    resolveOldDate(jsonResponse(listResponse([
      doctorAppointment({ patient_name: "Old Date Patient" }),
    ])));
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Old Date Patient" })).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "New Date Patient" })).toBeInTheDocument();
    });
  });

  it("confirms a CSRF-protected status update, prevents duplicate submission, and refreshes", async () => {
    const user = userEvent.setup();
    let updateStatus = false;
    let resolveUpdate;
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/doctor/appointments?date=2026-12-08&page=1") {
        return Promise.resolve(jsonResponse(listResponse([
          doctorAppointment({ status: updateStatus ? "completed" : "booked" }),
        ])));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "doctor-status-csrf" }));
      }
      if (url === "/api/v1/doctor/appointments/21/status") {
        return new Promise((resolve) => {
          resolveUpdate = () => {
            updateStatus = true;
            resolve(jsonResponse({
              appointment: doctorAppointment({ status: "completed" }),
              message: "Appointment status updated successfully.",
            }));
          };
        });
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderDashboard("/dashboard/doctor?date=2026-12-08");

    await user.click(await screen.findByRole("button", { name: "Mark completed" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Mark Patient Example's appointment as Completed?");
    await user.click(screen.getByRole("button", { name: "Confirm status" }));
    expect(await screen.findByRole("button", { name: "Updating..." })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Updating..." }));
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/v1/doctor/appointments/21/status"))
      .toHaveLength(1);

    resolveUpdate();
    expect(await screen.findByText("Appointment status updated successfully.")).toBeInTheDocument();
    expect(await screen.findByText("Completed", { selector: "span" })).toBeInTheDocument();
    const statusRequest = fetchMock.mock.calls.find(([url]) => url === "/api/v1/doctor/appointments/21/status");
    expect(statusRequest[1].method).toBe("PATCH");
    expect(JSON.parse(statusRequest[1].body)).toEqual({ status: "completed" });
    expect(statusRequest[1].headers.get("X-CSRF-Token")).toBe("doctor-status-csrf");
  });

  it("shows a status conflict and refreshes the appointment data", async () => {
    const user = userEvent.setup();
    let listRequests = 0;
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/doctor/appointments?date=2026-12-08&page=1") {
        listRequests += 1;
        return Promise.resolve(jsonResponse(listResponse([
          doctorAppointment({ status: listRequests > 1 ? "completed" : "booked" }),
        ])));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "doctor-status-csrf" }));
      }
      if (url === "/api/v1/doctor/appointments/21/status") {
        return Promise.resolve(jsonResponse({
          error: {
            code: "appointment_status_not_allowed",
            message: "Only booked appointments can be completed or marked no-show.",
          },
        }, 409));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));
    renderDashboard("/dashboard/doctor?date=2026-12-08");

    await user.click(await screen.findByRole("button", { name: "Mark no-show" }));
    await user.click(screen.getByRole("button", { name: "Confirm status" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Only booked appointments can be completed or marked no-show.",
    );
    expect(await screen.findByText("Completed", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark completed" })).not.toBeInTheDocument();
    expect(listRequests).toBe(2);
  });

  it("offers a retry after the appointment list fails and shows the empty state", async () => {
    const user = userEvent.setup();
    let failed = false;
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/doctor/appointments?date=2026-12-08&page=1") {
        if (!failed) {
          failed = true;
          return Promise.resolve(jsonResponse({
            error: { code: "service_unavailable", message: "Doctor appointments are unavailable." },
          }, 503));
        }
        return Promise.resolve(jsonResponse(listResponse([])));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));
    renderDashboard("/dashboard/doctor?date=2026-12-08");

    expect(await screen.findByRole("alert")).toHaveTextContent("Doctor appointments are unavailable.");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No appointments on this date.")).toBeInTheDocument();
  });
});
