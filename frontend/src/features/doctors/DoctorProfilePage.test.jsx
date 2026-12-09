import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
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
      <Routes>
        <Route path="/doctors/:doctorId" element={<ProfileHarness />} />
      </Routes>
    </MemoryRouter>,
  );
}

function mockProfileApi({ slotsByDate, calls = [] }) {
  vi.stubGlobal("fetch", vi.fn((url) => {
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

  it("rejects a malformed doctor ID without making API requests", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    renderProfile("/doctors/not-a-number");

    expect(await screen.findByRole("alert")).toHaveTextContent("Doctor not found.");
    expect(screen.queryByRole("heading", { name: "Available appointments" })).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});
