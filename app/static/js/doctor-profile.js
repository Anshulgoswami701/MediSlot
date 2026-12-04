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
  const bookingActions = page.querySelector("[data-booking-actions]");
  const bookingAccessMessage = page.querySelector("[data-booking-access-message]");
  const bookingResult = page.querySelector("[data-booking-result]");
  const bookingButton = page.querySelector("[data-book-appointment]");
  const signInLink = page.querySelector("[data-sign-in-link]");
  const createAccountLink = page.querySelector("[data-create-account-link]");
  const appointmentsLink = page.querySelector("[data-appointments-link]");
  const receiptLink = page.querySelector("[data-receipt-link]");
  const bookingDisclaimer = page.querySelector("[data-booking-disclaimer]");
  const loginHeaderLink = document.querySelector("[data-profile-login]");
  const registerHeaderLink = document.querySelector("[data-profile-register]");
  const queryParams = new URLSearchParams(window.location.search);
  const today = new Date();
  const localToday = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
  const requestedDate = queryParams.get("date");
  let selectedSlot = null;
  let selectedButton = null;
  let bookingRole = null;
  let bookingAccessLoaded = false;

  dateInput.min = localToday;
  dateInput.value = requestedDate && requestedDate >= localToday
    ? requestedDate
    : localToday;

  function setAuthLinkDestination(link, path) {
    const returnUrl = new URL(window.location.href);
    returnUrl.searchParams.set("date", dateInput.value);
    if (selectedSlot) returnUrl.searchParams.set("start_at", selectedSlot.start_at);
    const authUrl = new URL(path, window.location.origin);
    authUrl.searchParams.set(
      "next",
      `${returnUrl.pathname}${returnUrl.search}`,
    );
    link.href = authUrl;
  }

  function updateAuthLinks() {
    setAuthLinkDestination(loginHeaderLink, "/login");
    setAuthLinkDestination(registerHeaderLink, "/register");
    setAuthLinkDestination(signInLink, "/login");
    setAuthLinkDestination(createAccountLink, "/register");
  }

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

  function updateBookingAccess() {
    bookingActions.hidden = !selectedSlot || !bookingAccessLoaded;
    if (!selectedSlot || !bookingAccessLoaded) return;

    bookingButton.hidden = bookingRole !== "patient";
    signInLink.hidden = bookingRole !== "guest";
    createAccountLink.hidden = bookingRole !== "guest";
    bookingAccessMessage.textContent = "";
    if (bookingRole === "other") {
      bookingAccessMessage.textContent = "Sign in with a patient account to book this time.";
    }
    if (bookingRole === "error") {
      bookingAccessMessage.textContent =
        "We could not verify your account. Refresh the page and try again.";
    }
    updateAuthLinks();
  }

  function updateSelectionUrl(slot) {
    const url = new URL(window.location.href);
    url.searchParams.set("date", dateInput.value);
    if (slot) {
      url.searchParams.set("start_at", slot.start_at);
    } else {
      url.searchParams.delete("start_at");
    }
    window.history.replaceState({}, "", url);
    updateAuthLinks();
  }

  function selectSlot(slot, button) {
    slotList.querySelectorAll("button").forEach((item) => {
      item.classList.remove("selected");
      item.setAttribute("aria-pressed", "false");
    });
    button.classList.add("selected");
    button.setAttribute("aria-pressed", "true");
    selectedSlot = slot;
    selectedButton = button;
    selectedSummary.textContent = `${dateInput.value} · ${slot.start_time}`;
    selectedPanel.hidden = false;
    appointmentsLink.hidden = true;
    bookingButton.disabled = false;
    bookingButton.textContent = "Book this appointment";
    bookingDisclaimer.textContent = "This time is not reserved until you confirm the booking.";
    showNotice(bookingResult, "");
    updateSelectionUrl(slot);
    updateBookingAccess();
  }

  function displaySlots(slots, preferredStartAt) {
    slotList.replaceChildren();
    selectedPanel.hidden = true;
    selectedSlot = null;
    selectedButton = null;
    bookingActions.hidden = true;
    appointmentsLink.hidden = true;

    if (!slots.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "No appointment times are available on this date. Try another date.";
      slotList.append(empty);
      return;
    }

    let restoredButton = null;
    let restoredSlot = null;
    slots.forEach((slot) => {
      const button = document.createElement("button");
      button.className = "slot-button";
      button.type = "button";
      button.textContent = slot.start_time;
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", () => selectSlot(slot, button));
      slotList.append(button);
      if (slot.start_at === preferredStartAt) {
        restoredButton = button;
        restoredSlot = slot;
      }
    });
    if (restoredButton && restoredSlot) selectSlot(restoredSlot, restoredButton);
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

  async function loadBookingAccess() {
    try {
      const response = await fetch("/api/v1/auth/me", {
        headers: { Accept: "application/json" },
      });
      const result = await response.json();
      if (response.status === 401) {
        bookingRole = "guest";
      } else if (!response.ok) {
        throw new Error(result.error?.message || "Could not verify your account.");
      } else {
        bookingRole = result.user.role === "patient" ? "patient" : "other";
      }
    } catch (error) {
      bookingRole = "error";
      showNotice(profileNotice, error.message || "Could not verify your account.", true);
    } finally {
      bookingAccessLoaded = true;
      updateBookingAccess();
    }
  }

  async function loadSlots() {
    showNotice(slotsNotice, "");
    slotList.replaceChildren();
    selectedPanel.hidden = true;
    loadButton.disabled = true;
    loadButton.textContent = "Loading…";
    const date = dateInput.value;
    const preferredStartAt = new URLSearchParams(window.location.search).get("start_at");

    try {
      const response = await requestJson(
        `/api/v1/doctors/${doctorId}/availability?date=${encodeURIComponent(date)}`,
      );
      displaySlots(response.slots, preferredStartAt);
      if (!selectedSlot) updateSelectionUrl(null);
    } catch (error) {
      showNotice(slotsNotice, error.message, true);
    } finally {
      loadButton.disabled = false;
      loadButton.textContent = "Show times";
    }
  }

  async function bookSelectedSlot() {
    if (!selectedSlot || bookingRole !== "patient") return;
    bookingButton.disabled = true;
    bookingButton.textContent = "Booking…";
    showNotice(bookingResult, "");
    try {
      const response = await requestJson("/api/v1/appointments", {
        method: "POST",
        body: {
          doctor_id: Number(doctorId),
          start_at: selectedSlot.start_at,
        },
      });
      const appointment = response.appointment;
      showNotice(
        bookingResult,
        `Appointment #${appointment.id} is confirmed for ${appointment.start_at}.`,
      );
      selectedSummary.textContent = `Confirmed · ${appointment.start_at}`;
      bookingDisclaimer.textContent = "Your appointment is booked.";
      appointmentsLink.hidden = false;
      if (receiptLink) {
        receiptLink.href = `/api/v1/appointments/${appointment.id}/receipt.pdf`;
        receiptLink.hidden = false;
      }
      selectedButton?.remove();
      selectedSlot = null;
      selectedButton = null;
      bookingButton.textContent = "Appointment booked";
      updateBookingAccess();
      appointmentsLink.hidden = false;
      updateSelectionUrl(null);
    } catch (error) {
      showNotice(bookingResult, error.message, true);
      bookingButton.disabled = false;
      bookingButton.textContent = "Book this appointment";
    }
  }

  dateForm.addEventListener("submit", (event) => {
    event.preventDefault();
    loadSlots();
  });
  dateInput.addEventListener("change", () => {
    selectedPanel.hidden = true;
    slotList.replaceChildren();
    selectedSlot = null;
    selectedButton = null;
    showNotice(slotsNotice, "");
    updateSelectionUrl(null);
  });
  bookingButton.addEventListener("click", bookSelectedSlot);

  updateAuthLinks();
  loadDoctor();
  loadBookingAccess();
  loadSlots();
});
