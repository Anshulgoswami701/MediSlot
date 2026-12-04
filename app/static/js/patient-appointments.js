document.addEventListener("DOMContentLoaded", () => {
  const page = document.querySelector("[data-patient-appointments]");
  if (!page) return;

  const appointmentList = page.querySelector("[data-appointment-list]");
  const notice = page.querySelector("[data-appointment-notice]");
  const pagination = page.querySelector("[data-appointment-pagination]");
  const pageLabel = page.querySelector("[data-page-label]");
  const previousButton = page.querySelector("[data-previous-page]");
  const nextButton = page.querySelector("[data-next-page]");
  const tabs = Array.from(page.querySelectorAll("[data-period]"));
  const clinicTimezone = page.dataset.clinicTimezone;
  const query = new URLSearchParams(window.location.search);
  let period = query.get("period") === "past" ? "past" : "upcoming";
  let currentPage = Number(query.get("page")) || 1;
  let requestSequence = 0;

  function localToday() {
    const today = new Date();
    return [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0"),
    ].join("-");
  }

  function formatAppointmentTime(value) {
    return new Intl.DateTimeFormat("en-IN", {
      dateStyle: "full",
      timeStyle: "short",
      timeZone: clinicTimezone,
    }).format(new Date(value));
  }

  function makeTextElement(tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function setTabs() {
    tabs.forEach((tab) => {
      const selected = tab.dataset.period === period;
      tab.classList.toggle("active", selected);
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
  }

  async function cancelAppointment(appointment) {
    const appointmentTime = formatAppointmentTime(appointment.start_at);
    if (
      !window.confirm(
        `Cancel your appointment with ${appointment.doctor_name} on ${appointmentTime}?`,
      )
    ) {
      return;
    }

    try {
      const response = await requestJson(
        `/api/v1/appointments/${appointment.id}/cancel`,
        { method: "POST" },
      );
      await loadAppointments();
      showNotice(notice, response.message);
    } catch (error) {
      showNotice(notice, error.message, true);
    }
  }

  function renderReschedulePanel(appointment) {
    const panel = document.createElement("section");
    panel.className = "reschedule-panel";
    panel.setAttribute("aria-label", `Reschedule ${appointment.doctor_name}`);
    const form = document.createElement("form");
    form.className = "reschedule-form";
    const dateLabel = document.createElement("label");
    dateLabel.className = "form-field";
    const dateLabelText = document.createElement("span");
    dateLabelText.textContent = "New appointment date";
    const dateInput = document.createElement("input");
    dateInput.className = "input-control";
    dateInput.type = "date";
    dateInput.name = "date";
    dateInput.required = true;
    dateInput.min = localToday();
    dateInput.value = appointment.start_at.slice(0, 10);
    dateLabel.append(dateLabelText, dateInput);

    const findButton = document.createElement("button");
    findButton.className = "secondary-button";
    findButton.type = "submit";
    findButton.textContent = "Find new times";
    form.append(dateLabel, findButton);

    const slotNotice = makeTextElement("p", "form-notice", "");
    slotNotice.setAttribute("role", "status");
    const slots = document.createElement("div");
    slots.className = "slot-list compact-slot-list";
    const confirmButton = document.createElement("button");
    confirmButton.className = "primary-link";
    confirmButton.type = "button";
    confirmButton.textContent = "Confirm new time";
    confirmButton.hidden = true;
    panel.append(form, slotNotice, slots, confirmButton);

    let selectedStartAt = null;
    let loadRequestSequence = 0;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const sequence = ++loadRequestSequence;
      findButton.disabled = true;
      findButton.textContent = "Loading…";
      slots.replaceChildren();
      confirmButton.hidden = true;
      selectedStartAt = null;
      showNotice(slotNotice, "");
      try {
        const response = await requestJson(
          `/api/v1/doctors/${appointment.doctor_id}/availability?date=${encodeURIComponent(dateInput.value)}`,
        );
        if (sequence !== loadRequestSequence) return;
        if (!response.slots.length) {
          showNotice(slotNotice, "No available times on this date.");
          return;
        }
        response.slots.forEach((slot) => {
          const button = document.createElement("button");
          button.className = "slot-button";
          button.type = "button";
          button.textContent = slot.start_time;
          button.setAttribute("aria-pressed", "false");
          button.addEventListener("click", () => {
            slots.querySelectorAll("button").forEach((item) => {
              item.classList.remove("selected");
              item.setAttribute("aria-pressed", "false");
            });
            button.classList.add("selected");
            button.setAttribute("aria-pressed", "true");
            selectedStartAt = slot.start_at;
            confirmButton.hidden = false;
          });
          slots.append(button);
        });
      } catch (error) {
        if (sequence === loadRequestSequence) {
          showNotice(slotNotice, error.message, true);
        }
      } finally {
        if (sequence === loadRequestSequence) {
          findButton.disabled = false;
          findButton.textContent = "Find new times";
        }
      }
    });
    confirmButton.addEventListener("click", async () => {
      if (!selectedStartAt) return;
      confirmButton.disabled = true;
      confirmButton.textContent = "Rescheduling…";
      try {
        const response = await requestJson(
          `/api/v1/appointments/${appointment.id}`,
          { method: "PATCH", body: { start_at: selectedStartAt } },
        );
        await loadAppointments();
        showNotice(notice, response.message);
      } catch (error) {
        showNotice(slotNotice, error.message, true);
        confirmButton.disabled = false;
        confirmButton.textContent = "Confirm new time";
      }
    });
    return panel;
  }

  function renderAppointments(appointments) {
    appointmentList.replaceChildren();
    if (!appointments.length) {
      const empty = makeTextElement(
        "p",
        "empty-state appointment-empty",
        period === "upcoming"
          ? "You have no upcoming appointments. Find a doctor to book your first visit."
          : "No past or cancelled appointments to show.",
      );
      appointmentList.append(empty);
      return;
    }

    appointments.forEach((appointment) => {
      const card = document.createElement("article");
      card.className = "appointment-card";
      const heading = makeTextElement("h2", "", appointment.doctor_name);
      const specialty = makeTextElement(
        "p",
        "appointment-specialty",
        appointment.specialty_name,
      );
      const dateTime = makeTextElement(
        "p",
        "appointment-time",
        formatAppointmentTime(appointment.start_at),
      );
      const status = makeTextElement(
        "span",
        `appointment-status status-${appointment.status}`,
        appointment.status.replace("_", " "),
      );
      const details = document.createElement("dl");
      details.className = "appointment-details";
      const duration = document.createElement("div");
      duration.append(
        makeTextElement("dt", "", "Duration"),
        makeTextElement("dd", "", `${appointment.duration_minutes} minutes`),
      );
      const fee = document.createElement("div");
      fee.append(
        makeTextElement("dt", "", "Consultation fee"),
        makeTextElement(
          "dd",
          "",
          appointment.consultation_fee === null
            ? "Not listed"
            : new Intl.NumberFormat("en-IN", {
              style: "currency",
              currency: "INR",
              maximumFractionDigits: 2,
            }).format(Number(appointment.consultation_fee)),
        ),
      );
      details.append(duration, fee);
      card.append(heading, specialty, dateTime, status, details);

      const receiptLink = document.createElement("a");
      receiptLink.className = "secondary-link";
      receiptLink.href = `/api/v1/appointments/${appointment.id}/receipt.pdf`;
      receiptLink.textContent = "Download PDF receipt";
      card.append(receiptLink);

      if (appointment.reason) {
        card.append(makeTextElement("p", "appointment-reason", appointment.reason));
      }
      if (period === "upcoming" && appointment.status === "booked") {
        const actions = document.createElement("div");
        actions.className = "appointment-actions";
        const rescheduleButton = document.createElement("button");
        rescheduleButton.className = "secondary-button";
        rescheduleButton.type = "button";
        rescheduleButton.textContent = "Reschedule";
        const cancelButton = document.createElement("button");
        cancelButton.className = "text-button";
        cancelButton.type = "button";
        cancelButton.textContent = "Cancel appointment";
        const rescheduleContainer = document.createElement("div");
        rescheduleContainer.className = "reschedule-container";
        rescheduleContainer.hidden = true;
        rescheduleButton.addEventListener("click", () => {
          const opening = rescheduleContainer.hidden;
          rescheduleContainer.hidden = !opening;
          rescheduleButton.setAttribute("aria-expanded", String(opening));
          if (opening && !rescheduleContainer.firstChild) {
            rescheduleContainer.append(renderReschedulePanel(appointment));
          }
        });
        cancelButton.addEventListener("click", () => cancelAppointment(appointment));
        actions.append(rescheduleButton, cancelButton);
        card.append(actions, rescheduleContainer);
      }
      appointmentList.append(card);
    });
  }

  async function loadAppointments() {
    const sequence = ++requestSequence;
    showNotice(notice, "");
    appointmentList.replaceChildren(
      makeTextElement("p", "empty-state", "Loading your appointments…"),
    );
    pagination.hidden = true;
    try {
      const response = await requestJson(
        `/api/v1/appointments?period=${period}&page=${currentPage}`,
      );
      if (sequence !== requestSequence) return;
      renderAppointments(response.appointments);
      currentPage = response.pagination.page;
      pagination.hidden = response.pagination.pages <= 1;
      pageLabel.textContent = `Page ${response.pagination.page} of ${response.pagination.pages}`;
      previousButton.disabled = currentPage <= 1;
      nextButton.disabled = !response.pagination.has_next;
      const url = new URL(window.location.href);
      url.searchParams.set("period", period);
      url.searchParams.set("page", String(currentPage));
      window.history.replaceState({}, "", url);
    } catch (error) {
      if (sequence !== requestSequence) return;
      appointmentList.replaceChildren();
      showNotice(notice, error.message, true);
    }
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      period = tab.dataset.period;
      currentPage = 1;
      setTabs();
      loadAppointments();
    });
  });
  previousButton.addEventListener("click", () => {
    currentPage -= 1;
    loadAppointments();
  });
  nextButton.addEventListener("click", () => {
    currentPage += 1;
    loadAppointments();
  });

  setTabs();
  loadAppointments();
});
