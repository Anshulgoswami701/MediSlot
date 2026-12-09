import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AdminAppointmentsPage } from "./AdminAppointmentsPage";
import { AdminDashboardPage } from "./AdminDashboardPage";
import { AdminDoctorsPage } from "./AdminDoctorsPage";
import { DoctorAvailabilityPage } from "./DoctorAvailabilityPage";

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

function reportResponse({
  from = "2026-12-01",
  to = "2026-12-09",
} = {}) {
  return {
    totals: { total: 2, booked: 1, cancelled: 0, completed: 1, no_show: 0 },
    by_doctor: [{
      doctor_id: 3,
      doctor_name: "Dr. Asha Example",
      total: 2,
      booked: 1,
      cancelled: 0,
      completed: 1,
      no_show: 0,
    }],
    by_date: [{
      date: "2026-12-08",
      total: 2,
      booked: 1,
      cancelled: 0,
      completed: 1,
      no_show: 0,
    }],
    from_date: from,
    to_date: to,
    timezone: "Asia/Kolkata",
  };
}

function adminAppointment(overrides = {}) {
  return {
    id: 21,
    patient_id: 42,
    patient_name: "Patient Example",
    patient_phone: "+91 98765 43210",
    doctor_id: 3,
    doctor_name: "Asha Example",
    specialty_name: "Cardiology",
    start_at: "2026-12-08T09:00+05:30",
    end_at: "2026-12-08T09:30+05:30",
    status: "booked",
    reason: "Annual checkup",
    duration_minutes: 30,
    consultation_fee: "500.00",
    ...overrides,
  };
}

function adminAppointmentsResponse(appointments, {
  from = "2026-11-09",
  to = "2026-12-09",
  page = 1,
  pages = 1,
  total = appointments.length,
} = {}) {
  return {
    appointments,
    from_date: from,
    to_date: to,
    timezone: "Asia/Kolkata",
    pagination: { page, pages, total, per_page: 20, has_next: page < pages },
  };
}

const doctor = {
  id: 3,
  user_id: 8,
  full_name: "Dr. Asha Example",
  email: "asha@example.test",
  phone: "+91 98765 43210",
  specialty_id: 1,
  specialty_name: "Cardiology",
  bio: "Patient-focused care.",
  consultation_fee: "500.00",
  appointment_duration_minutes: 30,
  is_active: true,
};

function renderAdminPage(component, path = "/dashboard/admin") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboard/admin" element={component} />
        <Route path="/dashboard/admin/appointments" element={component} />
        <Route path="/dashboard/admin/doctors" element={component} />
        <Route
          path="/dashboard/admin/doctors/:doctorId/availability"
          element={<DoctorAvailabilityPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("AdminDashboardPage", () => {
  it("shows report totals and doctor/day breakdowns and applies the date range", async () => {
    const user = userEvent.setup();
    const requests = [];
    vi.stubGlobal("fetch", vi.fn((url) => {
      requests.push(url);
      if (url === "/api/v1/admin/reports/appointments") {
        return Promise.resolve(jsonResponse(reportResponse()));
      }
      if (url === "/api/v1/admin/reports/appointments?from=2026-12-01&to=2026-12-09") {
        return Promise.resolve(jsonResponse(reportResponse()));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));
    renderAdminPage(<AdminDashboardPage />);

    expect(await screen.findByText("Dr. Asha Example")).toBeInTheDocument();
    expect(screen.getByText("Daily activity")).toBeInTheDocument();
    expect(screen.getAllByText("Total")).toHaveLength(3);
    expect(screen.getByText((_, element) => (
      element?.tagName === "P"
      && element.textContent.includes("Reporting 2026-12-01 through 2026-12-09")
    ))).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-12-09" } });
    await user.click(screen.getByRole("button", { name: "Apply date range" }));

    await waitFor(() => {
      expect(requests).toContain("/api/v1/admin/reports/appointments?from=2026-12-01&to=2026-12-09");
    });
  });

  it("rejects a reversed date range without making another request", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(reportResponse()));
    vi.stubGlobal("fetch", fetchMock);
    renderAdminPage(<AdminDashboardPage />);
    await screen.findByText("Daily activity");
    const initialRequestCount = fetchMock.mock.calls.length;

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-09" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-12-01" } });
    await user.click(screen.getByRole("button", { name: "Apply date range" }));

    expect(screen.getByRole("alert")).toHaveTextContent("The start date must not be after the end date.");
    expect(fetchMock).toHaveBeenCalledTimes(initialRequestCount);
  });
});

describe("AdminAppointmentsPage", () => {
  it("applies status, doctor, and text filters while preserving them in pagination", async () => {
    const user = userEvent.setup();
    const requests = [];
    vi.stubGlobal("fetch", vi.fn((url) => {
      requests.push(url);
      if (url === "/api/v1/admin/doctors") {
        return Promise.resolve(jsonResponse({ doctors: [doctor] }));
      }
      const requestUrl = new URL(url, "http://localhost");
      if (requestUrl.pathname === "/api/v1/admin/appointments") {
        const page = Number(requestUrl.searchParams.get("page"));
        return Promise.resolve(jsonResponse(adminAppointmentsResponse(
          [adminAppointment()],
          { page, pages: 2, total: 21 },
        )));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));
    renderAdminPage(<AdminAppointmentsPage />, "/dashboard/admin/appointments");
    const userName = await screen.findByRole("heading", { name: "Patient Example" });
    expect(userName).toBeInTheDocument();
    expect(screen.getByText((_, element) => (
      element?.tagName === "P" && element.textContent.includes("Asia/Kolkata")
    ))).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-12-09" } });
    await user.selectOptions(screen.getByLabelText("Status"), "cancelled");
    await user.selectOptions(screen.getByLabelText("Doctor"), "3");
    await user.type(screen.getByLabelText("Patient or doctor name"), "Patient");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    const filteredRequest = "/api/v1/admin/appointments?from=2026-12-01&to=2026-12-09&status=cancelled&doctor_id=3&q=Patient&page=1";
    await waitFor(() => expect(requests).toContain(filteredRequest));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(requests).toContain(
      "/api/v1/admin/appointments?from=2026-12-01&to=2026-12-09&status=cancelled&doctor_id=3&q=Patient&page=2",
    );
    expect(screen.getByText("Page 2 of 2")).toBeInTheDocument();
  });

  it("confirms admin cancellation with CSRF and refreshes the list", async () => {
    const user = userEvent.setup();
    let cancelled = false;
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/admin/doctors") {
        return Promise.resolve(jsonResponse({ doctors: [doctor] }));
      }
      if (url === "/api/v1/admin/appointments?page=1") {
        return Promise.resolve(jsonResponse(adminAppointmentsResponse(
          cancelled ? [] : [adminAppointment()],
        )));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "admin-cancel-csrf" }));
      }
      if (url === "/api/v1/appointments/21/cancel") {
        cancelled = true;
        return Promise.resolve(jsonResponse({
          appointment: adminAppointment({ status: "cancelled" }),
          message: "Appointment cancelled successfully.",
        }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAdminPage(<AdminAppointmentsPage />, "/dashboard/admin/appointments");

    await user.click(await screen.findByRole("button", { name: "Cancel appointment" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Cancel appointment #21 for Patient Example");
    await user.click(screen.getByRole("button", { name: "Confirm cancellation" }));

    expect(await screen.findByText("Appointment cancelled successfully.")).toBeInTheDocument();
    expect(await screen.findByText("No appointments match these filters.")).toBeInTheDocument();
    const cancelRequest = fetchMock.mock.calls.find(([url]) => url === "/api/v1/appointments/21/cancel");
    expect(cancelRequest[1].method).toBe("POST");
    expect(cancelRequest[1].headers.get("X-CSRF-Token")).toBe("admin-cancel-csrf");
  });
});

describe("AdminDoctorsPage", () => {
  it("creates a doctor with the existing validation and CSRF contract", async () => {
    const user = userEvent.setup();
    let createdDoctor = null;
    const fetchMock = vi.fn((url, options = {}) => {
      if (url === "/api/v1/admin/doctors" && options.method === "POST") {
        createdDoctor = {
          ...doctor,
          id: 4,
          full_name: JSON.parse(options.body).full_name,
          email: JSON.parse(options.body).email,
        };
        return Promise.resolve(jsonResponse({ doctor: createdDoctor }, 201));
      }
      if (url === "/api/v1/admin/doctors" && options.method === "GET") {
        return Promise.resolve(jsonResponse({ doctors: createdDoctor ? [createdDoctor] : [] }));
      }
      if (url === "/api/v1/admin/specialties" && options.method === "GET") {
        return Promise.resolve(jsonResponse({ specialties: [{ id: 1, name: "Cardiology" }] }));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "doctor-create-csrf" }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAdminPage(<AdminDoctorsPage />, "/dashboard/admin/doctors");

    await screen.findByRole("heading", { name: "Add a doctor" });
    await user.type(screen.getByLabelText("Full name"), "Dr. New Example");
    await user.type(screen.getByLabelText("Email address"), "new@example.test");
    await user.type(screen.getByLabelText("Temporary password"), "StrongDoctor123");
    await user.selectOptions(screen.getByLabelText("Specialty"), "1");
    await user.click(screen.getByRole("button", { name: "Save doctor" }));

    expect(await screen.findByText("Doctor account created.")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Dr. New Example" })).toBeInTheDocument();
    const createCall = fetchMock.mock.calls.find(([url, options]) => (
      url === "/api/v1/admin/doctors" && options?.method === "POST"
    ));
    expect(JSON.parse(createCall[1].body)).toEqual({
      full_name: "Dr. New Example",
      email: "new@example.test",
      phone: null,
      specialty_id: 1,
      bio: null,
      consultation_fee: null,
      appointment_duration_minutes: 30,
      password: "StrongDoctor123",
    });
    expect(createCall[1].headers.get("X-CSRF-Token")).toBe("doctor-create-csrf");
  });

  it("edits a doctor and requires confirmation before deactivation", async () => {
    const user = userEvent.setup();
    let currentDoctor = { ...doctor };
    const fetchMock = vi.fn((url, options = {}) => {
      if (url === "/api/v1/admin/doctors") {
        return Promise.resolve(jsonResponse({ doctors: [currentDoctor] }));
      }
      if (url === "/api/v1/admin/specialties") {
        return Promise.resolve(jsonResponse({ specialties: [{ id: 1, name: "Cardiology" }] }));
      }
      if (url === "/api/v1/admin/doctors/3" && options.method === "PATCH") {
        const body = JSON.parse(options.body);
        currentDoctor = { ...currentDoctor, ...body };
        return Promise.resolve(jsonResponse({ doctor: currentDoctor }));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "doctor-update-csrf" }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAdminPage(<AdminDoctorsPage />, "/dashboard/admin/doctors");

    await user.click(await screen.findByRole("button", { name: "Edit profile" }));
    expect(screen.getByRole("heading", { name: "Edit Dr. Asha Example" })).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Full name"));
    await user.type(screen.getByLabelText("Full name"), "Dr. Asha Updated");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Doctor profile updated.")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Dr. Asha Updated" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Deactivate" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Deactivate Dr. Asha Updated's account?");
    await user.click(screen.getByRole("button", { name: "Confirm deactivation" }));

    expect(await screen.findByText("Dr. Asha Updated was deactivated.")).toBeInTheDocument();
    expect(await screen.findByText("Inactive")).toBeInTheDocument();
    const doctorUpdates = fetchMock.mock.calls.filter(([url, options]) => (
      url === "/api/v1/admin/doctors/3" && options.method === "PATCH"
    ));
    expect(JSON.parse(doctorUpdates[0][1].body).full_name).toBe("Dr. Asha Updated");
    expect(JSON.parse(doctorUpdates[1][1].body)).toEqual({ is_active: false });
  });
});

describe("DoctorAvailabilityPage", () => {
  const weeklyHours = [{
    weekday: 0,
    start_time: "09:00",
    end_time: "17:00",
    break_start: "12:00",
    break_end: "13:00",
    is_available: true,
  }];

  it("loads and saves clinic schedule hours and unavailable dates with CSRF", async () => {
    const user = userEvent.setup();
    let saved = false;
    const fetchMock = vi.fn((url, options = {}) => {
      if (url === "/api/v1/admin/doctors/3/availability" && options.method === "PUT") {
        saved = true;
        return Promise.resolve(jsonResponse({ doctor_id: 3, weekly_hours: 1, unavailable_dates: 1 }));
      }
      if (url === "/api/v1/admin/doctors/3/availability" && options.method === "GET") {
        return Promise.resolve(jsonResponse({
          doctor_id: 3,
          weekly_hours: saved ? [{ ...weeklyHours[0], start_time: "10:00" }] : weeklyHours,
          unavailable_dates: saved ? [{ date: "2026-12-25", reason: "Clinic closed" }] : [],
        }));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "availability-csrf" }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderAdminPage(<DoctorAvailabilityPage />, "/dashboard/admin/doctors/3/availability");

    const monday = await screen.findByRole("group", { name: "Monday" });
    fireEvent.change(within(monday).getByLabelText("Opens"), { target: { value: "10:00" } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-25" } });
    await user.type(screen.getByLabelText("Reason (optional)"), "Clinic closed");
    await user.click(screen.getByRole("button", { name: "Add date" }));
    await user.click(screen.getByRole("button", { name: "Save schedule" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Schedule saved: 1 working windows and 1 unavailable dates.",
    );
    const saveCall = fetchMock.mock.calls.find(([url, options]) => (
      url === "/api/v1/admin/doctors/3/availability" && options?.method === "PUT"
    ));
    expect(JSON.parse(saveCall[1].body)).toEqual({
      weekly_hours: [{
        weekday: 0,
        start_time: "10:00",
        end_time: "17:00",
        break_start: "12:00",
        break_end: "13:00",
      }],
      unavailable_dates: [{ date: "2026-12-25", reason: "Clinic closed" }],
    });
    expect(saveCall[1].headers.get("X-CSRF-Token")).toBe("availability-csrf");
  });

  it("surfaces schedule conflicts while preserving the unsaved changes", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn((url, options = {}) => {
      if (url === "/api/v1/admin/doctors/3/availability" && options.method === "PUT") {
        return Promise.resolve(jsonResponse({
          error: {
            code: "schedule_conflicts_with_bookings",
            message: "The new schedule conflicts with existing upcoming appointments.",
          },
        }, 409));
      }
      if (url === "/api/v1/admin/doctors/3/availability" && options.method === "GET") {
        return Promise.resolve(jsonResponse({
          doctor_id: 3,
          weekly_hours: weeklyHours,
          unavailable_dates: [],
        }));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "availability-csrf" }));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));
    renderAdminPage(<DoctorAvailabilityPage />, "/dashboard/admin/doctors/3/availability");

    const monday = await screen.findByRole("group", { name: "Monday" });
    fireEvent.change(within(monday).getByLabelText("Opens"), { target: { value: "10:00" } });
    await user.click(screen.getByRole("button", { name: "Save schedule" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The new schedule conflicts with existing upcoming appointments.",
    );
    expect(within(monday).getByLabelText("Opens")).toHaveValue("10:00");
  });
});
