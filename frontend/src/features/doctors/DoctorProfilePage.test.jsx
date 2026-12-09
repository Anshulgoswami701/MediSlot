import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider } from "../../auth/AuthContext";
import { DoctorProfilePage } from "./DoctorProfilePage";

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

const doctor = {
  id: 17,
  full_name: "Dr. Asha Example",
  specialty_name: "Cardiology",
  bio: "Patient-focused cardiology care.",
  consultation_fee: "500.00",
  appointment_duration_minutes: 30,
};

function slot(startAt, startTime) {
  return { start_at: startAt, start_time: startTime };
}

function ProfileHarness() {
  const location = useLocation();
  return (
    <>
      <DoctorProfilePage />
      <output data-testid="current-search">{location.search}</output>
    </>
  );
}

function renderProfile(initialEntry = "/doctors/17") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <Routes>
          <Route path="/doctors/:doctorId" element={<ProfileHarness />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

function mockProfileApi({ slotsByDate, calls = [] }) {
  vi.stubGlobal("fetch", vi.fn((url) => {
    if (url === "/api/v1/auth/me") {
      return Promise.resolve(jsonResponse({ error: { code: "unauthorized" } }, 401));
    }
    if (url === "/api/v1/doctors/17") {
      return Promise.resolve(jsonResponse({ doctor }));
    }
    if (url.startsWith("/api/v1/doctors/17/availability?")) {
      const requestUrl = new URL(url, "http://localhost");
      const date = requestUrl.searchParams.get("date");
      calls.push(date);
      return Promise.resolve(jsonResponse({
        doctor_id: 17,
        date,
        timezone: "Asia/Kolkata",
        duration_minutes: 30,
        slots: slotsByDate[date] || [],
      }));
    }
    throw new Error(`Unexpected API request: ${url}`);
  }));
}

describe("DoctorProfilePage", () => {
  it("loads the doctor and date-specific slots, restores a selected slot, and keeps it in the URL", async () => {
    const user = userEvent.setup();
    const calls = [];
    const startAt = "2099-05-01T10:00:00+05:30";
    mockProfileApi({
      calls,
      slotsByDate: {
        "2099-05-01": [slot(startAt, "10:00 AM"), slot("2099-05-01T10:30:00+05:30", "10:30 AM")],
      },
    });

    renderProfile(`/doctors/17?date=2099-05-01&start_at=${encodeURIComponent(startAt)}`);

    expect(await screen.findByRole("heading", { name: "Dr. Asha Example" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Available appointments", level: 2 })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "10:00 AM" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Times are shown in Asia/Kolkata.")).toBeInTheDocument();
    expect(screen.getByText(/10:00 AM \(Asia\/Kolkata\)/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "10:30 AM" }));
    await waitFor(() => {
      expect(new URLSearchParams(screen.getByTestId("current-search").textContent).get("start_at"))
        .toBe("2099-05-01T10:30:00+05:30");
    });
    expect(calls).toEqual(["2099-05-01"]);
  });

  it("loads availability for a selected date and clears the previously selected time", async () => {
    const user = userEvent.setup();
    const calls = [];
    mockProfileApi({
      calls,
      slotsByDate: {
        "2099-05-01": [slot("2099-05-01T10:00:00+05:30", "10:00 AM")],
        "2099-05-02": [slot("2099-05-02T11:00:00+05:30", "11:00 AM")],
      },
    });

    renderProfile("/doctors/17?date=2099-05-01");
    await user.click(await screen.findByRole("button", { name: "10:00 AM" }));
    fireEvent.change(screen.getByLabelText("Appointment date"), { target: { value: "2099-05-02" } });
    await user.click(screen.getByRole("button", { name: "Show times" }));

    expect(await screen.findByRole("button", { name: "11:00 AM" })).toHaveAttribute("aria-pressed", "false");
    await waitFor(() => {
      expect(new URLSearchParams(screen.getByTestId("current-search").textContent).get("date"))
        .toBe("2099-05-02");
    });
    expect(new URLSearchParams(screen.getByTestId("current-search").textContent).has("start_at")).toBe(false);
    expect(calls).toEqual(["2099-05-01", "2099-05-02"]);
  });

  it("shows an empty state when no appointment times are available", async () => {
    mockProfileApi({ slotsByDate: { "2099-05-01": [] } });
    renderProfile("/doctors/17?date=2099-05-01");

    expect(await screen.findByText("No appointment times are available on this date.")).toBeInTheDocument();
  });

  it("preserves the selected date and slot when a guest follows the sign-in or registration link", async () => {
    const user = userEvent.setup();
    const startAt = "2099-05-01T10:00:00+05:30";
    mockProfileApi({
      slotsByDate: { "2099-05-01": [slot(startAt, "10:00 AM")] },
    });
    renderProfile("/doctors/17?date=2099-05-01");

    await user.click(await screen.findByRole("button", { name: "10:00 AM" }));
    const expectedReturnPath = `/doctors/17?${new URLSearchParams({
      date: "2099-05-01",
      start_at: startAt,
    }).toString()}`;
    const signInLink = screen.getByRole("link", { name: "Sign in to book" });
    const registerLink = screen.getByRole("link", { name: "Create patient account" });
    expect(new URL(signInLink.href).searchParams.get("next")).toBe(expectedReturnPath);
    expect(new URL(registerLink.href).searchParams.get("next")).toBe(expectedReturnPath);
  });

  it("submits a CSRF-protected booking once and shows the confirmation and receipt links", async () => {
    const user = userEvent.setup();
    let resolveBooking;
    const fetchMock = vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({
          user: { id: 8, full_name: "Patient Example", email: "patient@example.test", role: "patient" },
        }));
      }
      if (url === "/api/v1/doctors/17") {
        return Promise.resolve(jsonResponse({ doctor }));
      }
      if (url === "/api/v1/doctors/17/availability?date=2099-05-01") {
        return Promise.resolve(jsonResponse({
          doctor_id: 17,
          date: "2099-05-01",
          timezone: "Asia/Kolkata",
          duration_minutes: 30,
          slots: [slot("2099-05-01T10:00:00+05:30", "10:00 AM")],
        }));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "booking-csrf" }));
      }
      if (url === "/api/v1/appointments") {
        return new Promise((resolve) => {
          resolveBooking = resolve;
        });
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderProfile("/doctors/17?date=2099-05-01");

    await user.click(await screen.findByRole("button", { name: "10:00 AM" }));
    await user.click(screen.getByRole("button", { name: "Book this appointment" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Confirm appointment booking");
    await user.click(screen.getByRole("button", { name: "Confirm booking" }));
    expect(await screen.findByRole("button", { name: "Booking..." })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Booking..." }));
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/v1/appointments")).toHaveLength(1);

    resolveBooking(jsonResponse({
      appointment: { id: 501, start_at: "2099-05-01T10:00:00+05:30" },
      message: "Your appointment has been booked.",
    }, 201));
    expect(await screen.findByRole("link", { name: "View my appointments" })).toHaveAttribute(
      "href",
      "/dashboard/patient",
    );
    expect(screen.getByRole("link", { name: "Download PDF receipt" })).toHaveAttribute(
      "href",
      "/api/v1/appointments/501/receipt.pdf",
    );
    const bookingRequest = fetchMock.mock.calls.find(([url]) => url === "/api/v1/appointments");
    expect(JSON.parse(bookingRequest[1].body)).toEqual({
      doctor_id: 17,
      start_at: "2099-05-01T10:00:00+05:30",
    });
    expect(bookingRequest[1].headers.get("X-CSRF-Token")).toBe("booking-csrf");
  });

  it("reports a slot conflict and refreshes availability before retrying", async () => {
    const user = userEvent.setup();
    let availabilityRequests = 0;
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({
          user: { id: 8, full_name: "Patient Example", email: "patient@example.test", role: "patient" },
        }));
      }
      if (url === "/api/v1/doctors/17") {
        return Promise.resolve(jsonResponse({ doctor }));
      }
      if (url === "/api/v1/doctors/17/availability?date=2099-05-01") {
        availabilityRequests += 1;
        return Promise.resolve(jsonResponse({
          doctor_id: 17,
          date: "2099-05-01",
          timezone: "Asia/Kolkata",
          duration_minutes: 30,
          slots: [slot("2099-05-01T10:00:00+05:30", "10:00 AM")],
        }));
      }
      if (url === "/api/v1/auth/csrf") {
        return Promise.resolve(jsonResponse({ csrf_token: "booking-csrf" }));
      }
      if (url === "/api/v1/appointments") {
        return Promise.resolve(jsonResponse({
          error: { code: "slot_unavailable", message: "That appointment time is no longer available." },
        }, 409));
      }
      throw new Error(`Unexpected API request: ${url}`);
    }));
    renderProfile("/doctors/17?date=2099-05-01");

    await user.click(await screen.findByRole("button", { name: "10:00 AM" }));
    await user.click(screen.getByRole("button", { name: "Book this appointment" }));
    await user.click(screen.getByRole("button", { name: "Confirm booking" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("That appointment time is no longer available.");
    await waitFor(() => expect(availabilityRequests).toBe(2));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("rejects a malformed doctor ID without making API requests", async () => {
    const fetch = vi.fn((url) => {
      if (url === "/api/v1/auth/me") {
        return Promise.resolve(jsonResponse({ error: { code: "unauthorized" } }, 401));
      }
      throw new Error(`Unexpected API request: ${url}`);
    });
    vi.stubGlobal("fetch", fetch);
    renderProfile("/doctors/not-a-number");

    expect(await screen.findByRole("alert")).toHaveTextContent("Doctor not found.");
    expect(screen.queryByRole("heading", { name: "Available appointments" })).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
