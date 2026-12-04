document.addEventListener("DOMContentLoaded", () => {
  const page = document.querySelector("[data-doctor-profile]");
  if (!page) return;

  const doctorId = page.dataset.doctorId;
  const profileNotice = page.querySelector("[data-profile-notice]");
  const slotsNotice = page.querySelector("[data-slots-notice]");
  const dateForm = page.querySelector("[data-date-form]");
  const dateInput = dateForm.elements.date;
  const loadButton = page.querySelector("[data-load-slots]");
  const slotList = page.querySelector("[data-slot-list]");
  const selectedPanel = page.querySelector("[data-selected-slot]");
  const selectedSummary = page.querySelector("[data-selected-summary]");
  const queryParams = new URLSearchParams(window.location.search);
  const today = new Date();
  const localToday = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
  const requestedDate = queryParams.get("date");
  dateInput.min = localToday;
  dateInput.value = requestedDate && requestedDate >= localToday
    ? requestedDate
    : localToday;

  function displayDoctor(doctor) {
    page.querySelector("[data-doctor-name]").textContent = doctor.full_name;
    page.querySelector("[data-doctor-specialty]").textContent = doctor.specialty_name;
    page.querySelector("[data-doctor-bio]").textContent =
      doctor.bio || "Contact the clinic for more information about this doctor's services.";
    page.querySelector("[data-doctor-fee]").textContent =
      doctor.consultation_fee === null
        ? "Not listed"
        : new Intl.NumberFormat("en-IN", {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 2,
        }).format(Number(doctor.consultation_fee));
    page.querySelector("[data-doctor-duration]").textContent =
      `${doctor.appointment_duration_minutes} minutes`;
  }

  function selectSlot(slot, button) {
    slotList.querySelectorAll("button").forEach((item) => {
      item.classList.remove("selected");
      item.setAttribute("aria-pressed", "false");
    });
    button.classList.add("selected");
    button.setAttribute("aria-pressed", "true");
    selectedSummary.textContent = `${dateInput.value} · ${slot.start_time}`;
    selectedPanel.hidden = false;
  }

  function displaySlots(slots) {
    slotList.replaceChildren();
    selectedPanel.hidden = true;

    if (!slots.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "No appointment times are available on this date. Try another date.";
      slotList.append(empty);
      return;
    }

    slots.forEach((slot) => {
      const button = document.createElement("button");
      button.className = "slot-button";
      button.type = "button";
      button.textContent = slot.start_time;
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => selectSlot(slot, button));
      slotList.append(button);
    });
  }

  async function loadDoctor() {
    try {
      const response = await requestJson(`/api/v1/doctors/${doctorId}`);
      displayDoctor(response.doctor);
    } catch (error) {
      showNotice(profileNotice, error.message, true);
      page.querySelector("[data-doctor-name]").textContent = "Doctor not available";
    }
  }

  async function loadSlots() {
    showNotice(slotsNotice, "");
    slotList.replaceChildren();
    selectedPanel.hidden = true;
    loadButton.disabled = true;
    loadButton.textContent = "Loading…";
    const date = dateInput.value;

    try {
      const response = await requestJson(
        `/api/v1/doctors/${doctorId}/availability?date=${encodeURIComponent(date)}`,
      );
      displaySlots(response.slots);
      const url = new URL(window.location.href);
      url.searchParams.set("date", date);
      window.history.replaceState({}, "", url);
    } catch (error) {
      showNotice(slotsNotice, error.message, true);
    } finally {
      loadButton.disabled = false;
      loadButton.textContent = "Show times";
    }
  }

  dateForm.addEventListener("submit", (event) => {
    event.preventDefault();
    loadSlots();
  });
  dateInput.addEventListener("change", () => {
    selectedPanel.hidden = true;
    slotList.replaceChildren();
    showNotice(slotsNotice, "");
  });

  loadDoctor();
  loadSlots();
});
