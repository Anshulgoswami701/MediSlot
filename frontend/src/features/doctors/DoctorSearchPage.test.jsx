import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { DoctorSearchPage } from "./DoctorSearchPage";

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

function doctor(id, fullName) {
  return {
    id,
    full_name: fullName,
    specialty_name: "Cardiology",
    bio: "Care description.",
    consultation_fee: "500.00",
    appointment_duration_minutes: 30,
  };
}

function SearchHarness() {
  const location = useLocation();
  return (
    <>
      <DoctorSearchPage />
      <output data-testid="current-search">{location.search}</output>
    </>
  );
}

function renderSearch(initialEntry = "/") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/" element={<SearchHarness />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("DoctorSearchPage", () => {
  it("restores filters from the URL and renders paginated results", async () => {
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/specialties") {
        return Promise.resolve(jsonResponse({ specialties: [{ id: 2, name: "Cardiology" }] }));
      }
      const requestUrl = new URL(url, "http://localhost");
      expect(requestUrl.searchParams.get("q")).toBe("Asha");
      expect(requestUrl.searchParams.get("specialty_id")).toBe("2");
      expect(requestUrl.searchParams.get("date")).toBe("2099-05-10");
      expect(requestUrl.searchParams.get("page")).toBe("2");
      return Promise.resolve(jsonResponse({
        doctors: [doctor(22, "Dr. Asha Example")],
        pagination: { page: 2, pages: 3, total: 25, has_next: true },
      }));
    }));

    renderSearch("/?q=Asha&specialty_id=2&date=2099-05-10&page=2");

    expect(await screen.findByRole("heading", { name: "Dr. Asha Example" })).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Doctor or specialty" })).toHaveValue("Asha");
    expect(screen.getByRole("combobox", { name: "Specialty" })).toHaveValue("2");
    expect(screen.getByLabelText(/Appointment date/)).toHaveValue("2099-05-10");
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
  });

  it("submits selected filters to the URL and advances the current page", async () => {
    const user = userEvent.setup();
    const doctorRequests = [];
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/specialties") {
        return Promise.resolve(jsonResponse({ specialties: [{ id: 4, name: "Pediatrics" }] }));
      }
      const requestUrl = new URL(url, "http://localhost");
      doctorRequests.push(requestUrl.searchParams);
      return Promise.resolve(jsonResponse({
        doctors: [doctor(33, "Dr. Riya Example")],
        pagination: {
          page: Number(requestUrl.searchParams.get("page")),
          pages: 2,
          total: 13,
          has_next: requestUrl.searchParams.get("page") === "1",
        },
      }));
    }));

    renderSearch();
    await screen.findByRole("heading", { name: "Dr. Riya Example" });
    await user.type(screen.getByRole("searchbox", { name: "Doctor or specialty" }), "Riya");
    await user.selectOptions(screen.getByRole("combobox", { name: "Specialty" }), "4");
    await user.type(screen.getByLabelText(/Appointment date/), "2099-06-11");
    await user.click(screen.getByRole("button", { name: "Search doctors" }));

    await waitFor(() => {
      expect(screen.getByTestId("current-search")).toHaveTextContent(
        "?q=Riya&specialty_id=4&date=2099-06-11&page=1",
      );
    });
    await waitFor(() => expect(doctorRequests.length).toBe(2));
    expect(doctorRequests[1].get("q")).toBe("Riya");
    expect(doctorRequests[1].get("specialty_id")).toBe("4");
    expect(doctorRequests[1].get("date")).toBe("2099-06-11");

    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      expect(screen.getByTestId("current-search")).toHaveTextContent("page=2");
    });
    await waitFor(() => expect(doctorRequests.length).toBe(3));
    expect(doctorRequests[2].get("page")).toBe("2");
    expect(doctorRequests[2].get("q")).toBe("Riya");
  });

  it("does not allow a slower stale search to replace newer results", async () => {
    const user = userEvent.setup();
    let resolveInitial;
    let resolveLatest;
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/specialties") {
        return Promise.resolve(jsonResponse({ specialties: [] }));
      }
      const params = new URL(url, "http://localhost").searchParams;
      if (params.get("q") === "latest") {
        return new Promise((resolve) => {
          resolveLatest = resolve;
        });
      }
      return new Promise((resolve) => {
        resolveInitial = resolve;
      });
    }));

    renderSearch();
    await waitFor(() => expect(resolveInitial).toBeTypeOf("function"));
    await user.type(screen.getByRole("searchbox", { name: "Doctor or specialty" }), "latest");
    await user.click(screen.getByRole("button", { name: "Search doctors" }));
    await waitFor(() => expect(resolveLatest).toBeTypeOf("function"));

    resolveLatest(jsonResponse({
      doctors: [doctor(51, "Latest result")],
      pagination: { page: 1, pages: 1, total: 1, has_next: false },
    }));
    expect(await screen.findByRole("heading", { name: "Latest result" })).toBeInTheDocument();

    resolveInitial(jsonResponse({
      doctors: [doctor(52, "Stale result")],
      pagination: { page: 1, pages: 1, total: 1, has_next: false },
    }));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Stale result" })).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Latest result" })).toBeInTheDocument();
  });

  it("renders explicit empty and API error states", async () => {
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/specialties") {
        return Promise.resolve(jsonResponse({ specialties: [] }));
      }
      return Promise.resolve(jsonResponse({ doctors: [], pagination: { page: 1, pages: 0, total: 0 } }));
    }));
    renderSearch();
    expect(await screen.findByText("Try another search.")).toBeInTheDocument();

    cleanup();
    vi.stubGlobal("fetch", vi.fn((url) => {
      if (url === "/api/v1/specialties") {
        return Promise.resolve(jsonResponse({ specialties: [] }));
      }
      return Promise.resolve(jsonResponse({
        error: { code: "service_unavailable", message: "Search is temporarily unavailable." },
      }, 503));
    }));
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes><Route path="/" element={<DoctorSearchPage />} /></Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Search is temporarily unavailable.");
  });
});
