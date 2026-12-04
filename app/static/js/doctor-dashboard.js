document.addEventListener("DOMContentLoaded", () => {
  const page = document.querySelector("[data-doctor-dashboard]");
  if (!page) return;

  const dateInput = page.querySelector("[data-doctor-date]");
  const dateForm = page.querySelector("[data-doctor-date-form]");
  const list = page.querySelector("[data-doctor-appointment-list]");
  const notice = page.querySelector("[data-doctor-notice]");
  const pagination = page.querySelector("[data-doctor-pagination]");
  const pageLabel = page.querySelector("[data-doctor-page-label]");
  const previousButton = page.querySelector("[data-doctor-previous]");
  const nextButton = page.querySelector("[data-doctor-next]");
  const tabs = Array.from(page.querySelectorAll("[data-status]"));
  const clinicTimezone = page.dataset.clinicTimezone;
  let selectedDate = new URLSearchParams(window.location.search).get("date") || localToday();
  let selectedStatus = new URLSearchParams(window.location.search).get("status") || "";
  let currentPage = Number(new URLSearchParams(window.location.search).get("page")) || 1;

  function localToday() {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: clinicTimezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${value.year}-${value.month}-${value.day}`;
  }

  function formatTime(value) {
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "full",
      timeStyle: "short",
      timeZone: clinicTimezone,
    }).format(new Date(value));
  }

  function makeText(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function setTabs() {
    tabs.forEach((tab) => {
      const active = tab.dataset.status === selectedStatus;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
  }

  function updateUrl() {
    const url = new URL(window.location.href);
    url.searchParams.set("date", selectedDate);
    url.searchParams.set("page", String(currentPage));
    if (selectedStatus) url.searchParams.set("status", selectedStatus);
    else url.searchParams.delete("status");
    window.history.replaceState({}, "", url);
  }

  async function updateStatus(appointment, status) {
    if (!window.confirm(`Mark this appointment as ${status.replace("_", " ")}?`)) return;
    try {
      const response = await requestJson(
        `/api/v1/doctor/appointments/${appointment.id}/status`,
        { method: "PATCH", body: { status } },
      );
      showNotice(notice, response.message);
      await loadAppointments();
    } catch (error) {
      showNotice(notice, error.message, true);
    }
  }

  function renderAppointments(appointments) {
    list.replaceChildren();
    if (!appointments.length) {
      list.append(makeText("p", "empty-state appointment-empty", "No appointments on this date."));
      return;
    }
    appointments.forEach((appointment) => {
      const card = document.createElement("article");
      card.className = "appointment-card";
      card.append(
        makeText("h2", "", appointment.patient_name),
        makeText("p", "appointment-time", formatTime(appointment.start_at)),
        makeText("span", `appointment-status status-${appointment.status}`, appointment.status.replace("_", " ")),
      );
      if (appointment.patient_phone) {
        card.append(makeText("p", "", `Phone: ${appointment.patient_phone}`));
      }
      if (appointment.reason) {
        card.append(makeText("p", "", `Reason: ${appointment.reason}`));
      }
      if (appointment.status === "booked") {
        const actions = document.createElement("div");
        actions.className = "appointment-actions";
        const complete = document.createElement("button");
        complete.type = "button";
        complete.className = "primary-button";
        complete.textContent = "Mark completed";
        complete.addEventListener("click", () => updateStatus(appointment, "completed"));
        const noShow = document.createElement("button");
        noShow.type = "button";
        noShow.className = "secondary-button";
        noShow.textContent = "Mark no-show";
        noShow.addEventListener("click", () => updateStatus(appointment, "no_show"));
        actions.append(complete, noShow);
        card.append(actions);
      }
      list.append(card);
    });
  }

  async function loadAppointments() {
    updateUrl();
    setTabs();
    list.replaceChildren();
    list.append(makeText("p", "empty-state", "Loading appointments…"));
    showNotice(notice, "");
    try {
      const params = new URLSearchParams({ date: selectedDate, page: String(currentPage) });
      if (selectedStatus) params.set("status", selectedStatus);
      const response = await requestJson(`/api/v1/doctor/appointments?${params}`);
      renderAppointments(response.appointments);
      pagination.hidden = response.pagination.pages <= 1;
      pageLabel.textContent = `Page ${response.pagination.page} of ${Math.max(response.pagination.pages, 1)} (${response.pagination.total} total)`;
      previousButton.disabled = currentPage <= 1;
      nextButton.disabled = !response.pagination.has_next;
    } catch (error) {
      list.replaceChildren();
      showNotice(notice, error.message, true);
    }
  }

  dateInput.value = selectedDate;
  dateForm.addEventListener("submit", (event) => {
    event.preventDefault();
    selectedDate = dateInput.value;
    currentPage = 1;
    loadAppointments();
  });
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      selectedStatus = tab.dataset.status;
      currentPage = 1;
      loadAppointments();
    });
  });
  previousButton.addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage -= 1;
      loadAppointments();
    }
  });
  nextButton.addEventListener("click", () => {
    currentPage += 1;
    loadAppointments();
  });
  loadAppointments();
});
