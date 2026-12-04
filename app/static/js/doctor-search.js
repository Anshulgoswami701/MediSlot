document.addEventListener("DOMContentLoaded", () => {
  const page = document.querySelector("[data-doctor-search]");
  if (!page) return;

  const form = page.querySelector("[data-search-form]");
  const results = page.querySelector("[data-doctor-results]");
  const notice = page.querySelector("[data-search-notice]");
  const count = page.querySelector("[data-result-count]");
  const pagination = page.querySelector("[data-pagination]");
  const pageLabel = page.querySelector("[data-page-label]");
  const previousButton = page.querySelector("[data-previous-page]");
  const nextButton = page.querySelector("[data-next-page]");
  const specialtySelect = form.elements.specialty_id;
  const dateInput = form.elements.date;
  const queryInput = form.elements.q;
  const searchButton = form.querySelector('button[type="submit"]');
  const today = new Date();
  const localToday = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
  const urlParams = new URLSearchParams(window.location.search);
  let currentPage = Number(urlParams.get("page")) || 1;
  let requestSequence = 0;

  queryInput.value = urlParams.get("q") || "";
  dateInput.min = localToday;
  dateInput.value = urlParams.get("date") || "";

  function renderDoctors(doctors) {
    results.replaceChildren();
    if (!doctors.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "No doctors match these filters. Try another search.";
      results.append(empty);
      return;
    }

    doctors.forEach((doctor) => {
      const card = document.createElement("article");
      card.className = "doctor-card patient-doctor-card";

      const specialty = document.createElement("p");
      specialty.className = "doctor-specialty";
      specialty.textContent = doctor.specialty_name;

      const name = document.createElement("h3");
      name.textContent = doctor.full_name;

      const bio = document.createElement("p");
      bio.className = "doctor-bio";
      bio.textContent = doctor.bio || "View this doctor's profile and appointment times.";

      const details = document.createElement("p");
      const fee = doctor.consultation_fee === null
        ? "Fee not listed"
        : new Intl.NumberFormat("en-IN", {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 2,
        }).format(Number(doctor.consultation_fee));
      details.textContent = `${fee} · ${doctor.appointment_duration_minutes} minute visit`;

      const link = document.createElement("a");
      link.className = "primary-link profile-link";
      link.href = `/doctors/${doctor.id}`;
      link.textContent = "View profile and times";

      card.append(specialty, name, bio, details, link);
      results.append(card);
    });
  }

  function updateSearchUrl(params) {
    const query = params.toString();
    window.history.replaceState(
      {},
      "",
      query ? `${window.location.pathname}?${query}` : window.location.pathname,
    );
  }

  async function searchDoctors(pageNumber) {
    const sequence = ++requestSequence;
    showNotice(notice, "");
    results.replaceChildren();
    searchButton.disabled = true;
    previousButton.disabled = true;
    nextButton.disabled = true;
    const loading = document.createElement("p");
    loading.className = "empty-state";
    loading.textContent = "Searching doctors…";
    results.append(loading);

    const params = new URLSearchParams();
    const query = queryInput.value.trim();
    if (query) params.set("q", query);
    if (specialtySelect.value) params.set("specialty_id", specialtySelect.value);
    if (dateInput.value) params.set("date", dateInput.value);
    params.set("page", String(pageNumber));

    try {
      const response = await requestJson(`/api/v1/doctors?${params.toString()}`);
      if (sequence !== requestSequence) return;
      currentPage = response.pagination.page;
      count.textContent = `${response.pagination.total} doctor${response.pagination.total === 1 ? "" : "s"} found`;
      renderDoctors(response.doctors);
      pagination.hidden = response.pagination.pages <= 1;
      pageLabel.textContent = `Page ${response.pagination.page} of ${response.pagination.pages}`;
      previousButton.disabled = response.pagination.page <= 1;
      nextButton.disabled = !response.pagination.has_next;
      updateSearchUrl(params);
    } catch (error) {
      if (sequence !== requestSequence) return;
      count.textContent = "";
      pagination.hidden = true;
      results.replaceChildren();
      showNotice(notice, error.message, true);
    } finally {
      if (sequence === requestSequence) searchButton.disabled = false;
    }
  }

  async function loadSpecialties() {
    let specialtyError = null;
    try {
      const response = await requestJson("/api/v1/specialties");
      response.specialties.forEach((specialty) => {
        const option = document.createElement("option");
        option.value = specialty.id;
        option.textContent = specialty.name;
        specialtySelect.append(option);
      });
      specialtySelect.value = urlParams.get("specialty_id") || "";
    } catch (error) {
      specialtyError = error;
    }
    await searchDoctors(currentPage);
    if (specialtyError) {
      showNotice(
        notice,
        `Specialty filters could not be loaded. ${specialtyError.message}`,
        true,
      );
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    searchDoctors(1);
  });
  previousButton.addEventListener("click", () => searchDoctors(currentPage - 1));
  nextButton.addEventListener("click", () => searchDoctors(currentPage + 1));

  loadSpecialties();
});
