document.addEventListener("DOMContentLoaded", () => {
  const page = document.querySelector("[data-doctor-manager]");
  if (!page) return;

  const form = page.querySelector("[data-doctor-form]");
  const list = page.querySelector("[data-doctor-list]");
  const notice = page.querySelector("[data-admin-notice]");
  const specialtySelect = page.querySelector("[data-specialty-select]");
  const passwordField = page.querySelector("[data-password-field]");
  const heading = page.querySelector("[data-form-heading]");
  const saveButton = page.querySelector("[data-save-doctor]");
  const cancelButton = page.querySelector("[data-cancel-edit]");
  let editingDoctorId = null;
  let specialties = [];

  function renderDoctors(doctors) {
    list.replaceChildren();
    if (!doctors.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "No doctors yet. Add the first doctor using the form above.";
      list.append(empty);
      return;
    }

    doctors.forEach((doctor) => {
      const card = document.createElement("article");
      card.className = "doctor-card";
      const heading = document.createElement("h3");
      heading.textContent = doctor.full_name;
      const detail = document.createElement("p");
      detail.textContent = `${doctor.specialty_name} · ${doctor.email}`;
      const duration = document.createElement("p");
      duration.textContent = `${doctor.appointment_duration_minutes} minute appointments`;
      const status = document.createElement("span");
      status.className = doctor.is_active ? "status-badge" : "status-badge inactive";
      status.textContent = doctor.is_active ? "Active" : "Inactive";

      const actions = document.createElement("div");
      actions.className = "doctor-actions";
      const editButton = document.createElement("button");
      editButton.className = "secondary-button";
      editButton.type = "button";
      editButton.textContent = "Edit profile";
      editButton.addEventListener("click", () => beginEdit(doctor));

      const availabilityLink = document.createElement("a");
      availabilityLink.className = "secondary-link";
      availabilityLink.href = `/dashboard/admin/doctors/${doctor.id}/availability`;
      availabilityLink.textContent = "Availability";

      const activeButton = document.createElement("button");
      activeButton.className = "secondary-button";
      activeButton.type = "button";
      activeButton.textContent = doctor.is_active ? "Deactivate" : "Activate";
      activeButton.addEventListener("click", () => updateActive(doctor));

      actions.append(editButton, availabilityLink, activeButton);
      card.append(heading, detail, duration, status, actions);
      list.append(card);
    });
  }

  async function loadDoctors() {
    const result = await requestJson("/api/v1/admin/doctors");
    renderDoctors(result.doctors);
  }

  function loadSpecialties(items) {
    specialties = items;
    specialtySelect.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Choose a specialty";
    specialtySelect.append(placeholder);
    items.forEach((specialty) => {
      const option = document.createElement("option");
      option.value = specialty.id;
      option.textContent = specialty.name;
      specialtySelect.append(option);
    });
  }

  function resetForm() {
    editingDoctorId = null;
    form.reset();
    heading.textContent = "Add a doctor";
    saveButton.textContent = "Save doctor";
    passwordField.hidden = false;
    form.elements.password.required = true;
    cancelButton.hidden = true;
    if (specialties.length) specialtySelect.value = "";
  }

  function beginEdit(doctor) {
    editingDoctorId = doctor.id;
    form.elements.full_name.value = doctor.full_name;
    form.elements.email.value = doctor.email;
    form.elements.phone.value = doctor.phone || "";
    form.elements.specialty_id.value = doctor.specialty_id;
    form.elements.consultation_fee.value = doctor.consultation_fee || "";
    form.elements.appointment_duration_minutes.value = doctor.appointment_duration_minutes;
    form.elements.bio.value = doctor.bio || "";
    passwordField.hidden = true;
    form.elements.password.required = false;
    heading.textContent = `Edit ${doctor.full_name}`;
    saveButton.textContent = "Save changes";
    cancelButton.hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function updateActive(doctor) {
    showNotice(notice, "");
    try {
      await requestJson(`/api/v1/admin/doctors/${doctor.id}`, {
        method: "PATCH",
        body: { is_active: !doctor.is_active },
      });
      showNotice(notice, `Doctor ${doctor.is_active ? "deactivated" : "activated"}.`);
      await loadDoctors();
    } catch (error) {
      showNotice(notice, error.message, true);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    showNotice(notice, "");
    const formData = new FormData(form);
    const payload = {
      full_name: formData.get("full_name").trim(),
      email: formData.get("email").trim(),
      phone: formData.get("phone").trim() || null,
      specialty_id: Number(formData.get("specialty_id")),
      bio: formData.get("bio").trim() || null,
      consultation_fee: formData.get("consultation_fee")
        ? Number(formData.get("consultation_fee"))
        : null,
      appointment_duration_minutes: Number(formData.get("appointment_duration_minutes")),
    };
    if (!editingDoctorId) payload.password = formData.get("password");

    saveButton.disabled = true;
    try {
      const method = editingDoctorId ? "PATCH" : "POST";
      const endpoint = editingDoctorId
        ? `/api/v1/admin/doctors/${editingDoctorId}`
        : "/api/v1/admin/doctors";
      await requestJson(endpoint, { method, body: payload });
      resetForm();
      showNotice(notice, "Doctor profile saved.");
      await loadDoctors();
    } catch (error) {
      showNotice(notice, error.message, true);
    } finally {
      saveButton.disabled = false;
    }
  });

  cancelButton.addEventListener("click", resetForm);

  Promise.all([
    requestJson("/api/v1/admin/specialties"),
    requestJson("/api/v1/admin/doctors"),
  ])
    .then(([specialtyResult, doctorResult]) => {
      loadSpecialties(specialtyResult.specialties);
      renderDoctors(doctorResult.doctors);
    })
    .catch((error) => showNotice(notice, error.message, true));
});
