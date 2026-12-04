document.addEventListener("DOMContentLoaded", () => {
  const page = document.querySelector("[data-admin-appointments]");
  if (!page) return;

  const form = page.querySelector("[data-admin-appointment-filters]");
  const fromInput = page.querySelector("[data-admin-from]");
  const toInput = page.querySelector("[data-admin-to]");
  const statusInput = page.querySelector("[data-admin-status]");
  const doctorInput = page.querySelector("[data-admin-doctor]");
  const queryInput = page.querySelector("[data-admin-query]");
  const list = page.querySelector("[data-admin-appointment-list]");
  const notice = page.querySelector("[data-admin-appointment-notice]");
  const pagination = page.querySelector("[data-admin-appointment-pagination]");
  const pageLabel = page.querySelector("[data-admin-page-label]");
  const previousButton = page.querySelector("[data-admin-previous]");
  const nextButton = page.querySelector("[data-admin-next]");
  const clinicTimezone = page.dataset.clinicTimezone;
  let currentPage = 1;

  function today() {
    const date = new Date();
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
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

  async function cancelAppointment(appointment) {
    if (!window.confirm(`Cancel appointment #${appointment.id} for ${appointment.patient_name}?`)) return;
    try {
      const response = await requestJson(
        `/api/v1/appointments/${appointment.id}/cancel`,
        { method: "POST" },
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
      list.append(makeText("p", "empty-state", "No appointments match these filters."));
      return;
    }
    appointments.forEach((appointment) => {
      const card = document.createElement("article");
      card.className = "appointment-card";
      card.append(
        makeText("h2", "", appointment.patient_name),
        makeText("p", "appointment-specialty", `Dr. ${appointment.doctor_name} · ${appointment.specialty_name}`),
        makeText("p", "appointment-time", formatTime(appointment.start_at)),
        makeText("span", `appointment-status status-${appointment.status}`, appointment.status.replace("_", " ")),
      );
      if (appointment.patient_phone) card.append(makeText("p", "", `Phone: ${appointment.patient_phone}`));
      if (appointment.reason) card.append(makeText("p", "appointment-reason", `Reason: ${appointment.reason}`));
      if (appointment.status === "booked") {
        const actions = document.createElement("div");
        actions.className = "appointment-actions";
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "secondary-button";
        cancel.textContent = "Cancel appointment";
        cancel.addEventListener("click", () => cancelAppointment(appointment));
        actions.append(cancel);
        card.append(actions);
      }
      list.append(card);
    });
  }

  async function loadAppointments() {
    showNotice(notice, "");
    list.replaceChildren();
    list.append(makeText("p", "empty-state", "Loading appointments…"));
    const params = new URLSearchParams({
      from: fromInput.value,
      to: toInput.value,
      page: String(currentPage),
    });
    if (statusInput.value) params.set("status", statusInput.value);
    if (doctorInput.value) params.set("doctor_id", doctorInput.value);
    if (queryInput.value.trim()) params.set("q", queryInput.value.trim());
    try {
      const response = await requestJson(`/api/v1/admin/appointments?${params}`);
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

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    currentPage = 1;
    loadAppointments();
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

  fromInput.value = today();
  toInput.value = today();
  Promise.all([
    requestJson("/api/v1/admin/doctors"),
  ]).then(([doctorResult]) => {
    doctorResult.doctors.forEach((doctor) => {
      const option = document.createElement("option");
      option.value = doctor.id;
      option.textContent = doctor.full_name;
      doctorInput.append(option);
    });
    loadAppointments();
  }).catch((error) => showNotice(notice, error.message, true));
});
