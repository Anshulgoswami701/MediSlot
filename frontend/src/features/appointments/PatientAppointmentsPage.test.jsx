import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { PatientAppointmentsPage } from "./PatientAppointmentsPage";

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

function appointment(overrides = {}) {
  return {
    id: 19,
    doctor_id: 3,
    doctor_name: "Dr. Asha Example",
    specialty_name: "Cardiology",
    start_at: "2099-05-01T10:00+05:30",
    end_at: "2099-05-01T10:30+05:30",
    status: "booked",
    reason: "Annual checkup",
    duration_minutes: 30,
    consultation_fee: "500.00",
    ...overrides,
  };
}

function listResponse(items, { page = 1, pages = 1, total = items.length, period = "upcoming" } = {}) {
  return {
    appointments: items,
    period,
    timezone: "Asia/Kolkata",
    pagination: { page, pages, total, per_page: 20, has_next: page < pages },
  };
}

function CurrentLocation() {
  const location = useLocation();
  return <output data-testid="current-location">{location.search}</output>;
}

function renderAppointments(entry = "/dashboard/patient") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/dashboard/patient"
          element={(
            <>
              <CurrentLocation />
              <PatientAppointmentsPage />
            </>
          )}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("PatientAppointmentsPage", () => {
  it("shows upcoming appointment details, clinic time, and the receipt download", async () => {
    vi.stubGlobal("fetch", vi.fn((url) => {
      expect(url).toBe("/api/v1/appointments?period=upcoming&page=1");
      return Promise.resolve(jsonResponse(listResponse([appointment()])));
    }));
    renderAppointments();

    expect(await screen.findByRole("heading", { name: "Dr. Asha Example" })).toBeInTheDocument();
    expect(screen.getByText("Booked")).toBeInTheDocument();
    expect(screen.getByText("Annual checkup")).toBeInTheDocument();
    expect(screen.getByText(/Times are shown in Asia\/Kolkata/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download PDF receipt" })).toHaveAttribute(
      "href",
      "/api/v1/appointments/19/receipt.pdf",
    );
  });

  it("keeps the period and page in the URL while switching tabs and paginating", async () => {
    const user = userEvent.setup();
    const requests = [];
    vi.stubGlobal("fetch", vi.fn((url) => {
      requests.push(url);
      const requestUrl = new URL(url, "http://localhost");
      const period = requestUrl.searchParams.get("period");
      const page = Number(requestUrl.searchParams.get("page"));
      return Promise.resolve(jsonResponse(listResponse(
        [appointment({ status: period === "past" ? "cancelled" : "booked" })],
        { page, pages: period === "past" ? 2 : 1, total: period === "past" ? 21 : 1, period },
      )));
    }));
    renderAppointments();
    await screen.findByRole("heading", { name: "Dr. Asha Example" });

    await user.click(screen.getByRole("tab", { name: "Past & cancelled" }));
    await waitFor(() => {
      expect(screen.getByTestId("current-location")).toHaveTextContent("period=past");
    });
    expect(await screen.findByText("Cancelled")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));

    await waitFor(() => {
      expect(screen.getByTestId("current-location")).toHaveTextContent("page=2");
    });
    expect(requests).toContain("/api/v1/appointments?period=past&page=2");
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
  });

  it("confirms cancellation, sends the CSRF-protected request, and refreshes the list", async () => {
    const user = userEvent.setup();
    let cancelled = false;
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/appointments?period=upcoming&page=1") {
        return Promise.resolve(jsonResponse(listResponse(cancelled ? [] : [appointment()])));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "cancel-csrf" }));
      }
      if (url === "/api/v1/appointments/19/cancel") {
        cancelled = true;
        return Promise.resolve(jsonResponse({
          appointment: appointment({ status: "cancelled" }),
          message: "Appointment cancelled successfully.",
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAppointments();

    await screen.findByRole("heading", { name: "Dr. Asha Example" });
    await user.click(screen.getByRole("button", { name: "Cancel appointment" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Cancel your appointment with Dr. Asha Example");
    await user.click(screen.getByRole("button", { name: "Confirm cancellation" }));

    expect(await screen.findByText("Appointment cancelled successfully.")).toBeInTheDocument();
    expect(await screen.findByText("You have no upcoming appointments.")).toBeInTheDocument();
    const cancelRequest = fetchMock.mock.calls.find(([url]) => url === "/api/v1/appointments/19/cancel");
    expect(cancelRequest[1].method).toBe("POST");
    expect(cancelRequest[1].headers.get("X-CSRF-Token")).toBe("cancel-csrf");
  });

  it("loads new times and reschedules an appointment through the existing API", async () => {
    const user = userEvent.setup();
    let rescheduled = false;
    const requests = [];
    vi.stubGlobal("fetch", vi.fn((url, options = {}) => {
      requests.push([url, options]);
      if (url === "/api/v1/appointments?period=upcoming&page=1") {
        return Promise.resolve(jsonResponse(listResponse([
          rescheduled
            ? appointment({ start_at: "2099-05-02T11:00+05:30", end_at: "2099-05-02T11:30+05:30" })
            : appointment(),
        ])));
      }
      if (url === "/api/v1/doctors/3/availability?date=2099-05-02") {
        return Promise.resolve(jsonResponse({
          timezone: "Asia/Kolkata",
          slots: [{ start_at: "2099-05-02T11:00+05:30", start_time: "11:00" }],
        }));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "reschedule-csrf" }));
      }
      if (url === "/api/v1/appointments/19") {
        rescheduled = true;
        return Promise.resolve(jsonResponse({
          appointment: appointment({ start_at: "2099-05-02T11:00+05:30" }),
          message: "Appointment rescheduled successfully.",
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));
    renderAppointments();

    await screen.findByRole("heading", { name: "Dr. Asha Example" });
    await user.click(screen.getByRole("button", { name: "Reschedule" }));
    fireEvent.change(screen.getByLabelText("New appointment date"), {
      target: { value: "2099-05-02" },
    });
    await user.click(screen.getByRole("button", { name: "Find new times" }));
    await user.click(await screen.findByRole("button", { name: "11:00" }));
    await user.click(screen.getByRole("button", { name: "Confirm new time" }));

    expect(await screen.findByText("Appointment rescheduled successfully.")).toBeInTheDocument();
    expect(screen.getByText(/2 May 2099/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close rescheduling" })).not.toBeInTheDocument();
    const patchRequest = requests.find(([url]) => url === "/api/v1/appointments/19");
    expect(patchRequest[1].method).toBe("PATCH");
    expect(JSON.parse(patchRequest[1].body)).toEqual({ start_at: "2099-05-02T11:00+05:30" });
    expect(patchRequest[1].headers.get("X-CSRF-Token")).toBe("reschedule-csrf");
  });

  it("does not render late availability results after the reschedule date changes", async () => {
    const user = userEvent.setup();
    let resolveOldDate;
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/appointments?period=upcoming&page=1") {
        return Promise.resolve(jsonResponse(listResponse([appointment()])));
      }
      if (url === "/api/v1/doctors/3/availability?date=2099-05-02") {
        return new Promise((resolve) => {
          resolveOldDate = resolve;
        });
      }
      if (url === "/api/v1/doctors/3/availability?date=2099-05-03") {
        return Promise.resolve(jsonResponse({
          timezone: "Asia/Kolkata",
          slots: [{ start_at: "2099-05-03T11:00+05:30", start_time: "11:00" }],
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));
    renderAppointments();
    await screen.findByRole("heading", { name: "Dr. Asha Example" });

    await user.click(screen.getByRole("button", { name: "Reschedule" }));
    fireEvent.change(screen.getByLabelText("New appointment date"), {
      target: { value: "2099-05-02" },
    });
    await user.click(screen.getByRole("button", { name: "Find new times" }));
    await waitFor(() => expect(resolveOldDate).toBeTypeOf("function"));

    fireEvent.change(screen.getByLabelText("New appointment date"), {
      target: { value: "2099-05-03" },
    });
    await user.click(screen.getByRole("button", { name: "Find new times" }));
    expect(await screen.findByRole("button", { name: "11:00" })).toBeInTheDocument();

    resolveOldDate(jsonResponse({
      timezone: "Asia/Kolkata",
      slots: [{ start_at: "2099-05-02T10:00+05:30", start_time: "10:00" }],
    }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "10:00" })).not.toBeInTheDocument();
    });
  });

  it("renders explicit empty and API failure states", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(listResponse([]))));
    renderAppointments();
    expect(await screen.findByText("You have no upcoming appointments.")).toBeInTheDocument();

    cleanup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({
      error: { code: "service_unavailable", message: "Appointments are unavailable." },
    }, 503)));
    renderAppointments();
    expect(await screen.findByRole("alert")).toHaveTextContent("Appointments are unavailable.");
  });
});
