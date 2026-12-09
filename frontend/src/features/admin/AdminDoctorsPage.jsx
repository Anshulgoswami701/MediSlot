import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Card, EmptyState, Input, Select, Spinner } from "../../components/ui";
import { Modal } from "../../components/Modal";
import { PasswordInput } from "../../components/PasswordInput";
import { requestJson } from "../../lib/api";

const emptyDoctorForm = {
  full_name: "",
  email: "",
  password: "",
  phone: "",
  specialty_id: "",
  consultation_fee: "",
  appointment_duration_minutes: "30",
  bio: "",
};

function apiFieldErrors(error) {
  return error.fields && typeof error.fields === "object" ? error.fields : {};
}

export function AdminDoctorsPage() {
  const [dataState, setDataState] = useState({
    status: "loading",
    doctors: [],
    specialties: [],
    error: null,
  });
  const [form, setForm] = useState(emptyDoctorForm);
  const [editingDoctor, setEditingDoctor] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [doctorToToggle, setDoctorToToggle] = useState(null);
  const [togglePending, setTogglePending] = useState(false);
  const [toggleError, setToggleError] = useState("");
  const [requestVersion, setRequestVersion] = useState(0);

  const loadData = useCallback(async () => {
    setDataState({ status: "loading", doctors: [], specialties: [], error: null });
    try {
      const [doctorResult, specialtyResult] = await Promise.all([
        requestJson("/api/v1/admin/doctors"),
        requestJson("/api/v1/admin/specialties"),
      ]);
      if (!Array.isArray(doctorResult.doctors) || !Array.isArray(specialtyResult.specialties)) {
        throw new Error("The doctor management response was invalid.");
      }
      setDataState({
        status: "ready",
        doctors: doctorResult.doctors,
        specialties: specialtyResult.specialties,
        error: null,
      });
    } catch (error) {
      setDataState({ status: "error", doctors: [], specialties: [], error });
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, requestVersion]);

  function updateField(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
    setFormError("");
  }

  function resetForm() {
    setEditingDoctor(null);
    setForm(emptyDoctorForm);
    setFieldErrors({});
    setFormError("");
  }

  function startEdit(doctor) {
    setEditingDoctor(doctor);
    setFieldErrors({});
    setFormError("");
    setForm({
      full_name: doctor.full_name,
      email: doctor.email,
      password: "",
      phone: doctor.phone || "",
      specialty_id: String(doctor.specialty_id),
      consultation_fee: doctor.consultation_fee || "",
      appointment_duration_minutes: String(doctor.appointment_duration_minutes),
      bio: doctor.bio || "",
    });
  }

  async function submitDoctor(event) {
    event.preventDefault();
    setSaving(true);
    setFieldErrors({});
    setFormError("");
    setNotice(null);
    const body = {
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim() || null,
      specialty_id: Number(form.specialty_id),
      bio: form.bio.trim() || null,
      consultation_fee: form.consultation_fee === "" ? null : form.consultation_fee,
      appointment_duration_minutes: Number(form.appointment_duration_minutes),
    };
    if (!editingDoctor) {
      body.password = form.password;
    }

    try {
      const path = editingDoctor
        ? `/api/v1/admin/doctors/${editingDoctor.id}`
        : "/api/v1/admin/doctors";
      const result = await requestJson(path, {
        method: editingDoctor ? "PATCH" : "POST",
        body,
      });
      if (!result?.doctor) {
        throw new Error("The doctor save response was invalid.");
      }
      const message = editingDoctor ? "Doctor profile updated." : "Doctor account created.";
      resetForm();
      setNotice({ message, variant: "success" });
      await loadData();
    } catch (error) {
      setFieldErrors(apiFieldErrors(error));
      setFormError(error.message || "The doctor profile could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  function closeToggleDialog() {
    if (!togglePending) {
      setDoctorToToggle(null);
      setToggleError("");
    }
  }

  async function confirmToggle() {
    if (!doctorToToggle || togglePending) {
      return;
    }
    setTogglePending(true);
    setToggleError("");
    try {
      const result = await requestJson(`/api/v1/admin/doctors/${doctorToToggle.id}`, {
        method: "PATCH",
        body: { is_active: !doctorToToggle.is_active },
      });
      if (!result?.doctor) {
        throw new Error("The doctor status response was invalid.");
      }
      const name = doctorToToggle.full_name;
      const nextState = doctorToToggle.is_active ? "deactivated" : "activated";
      setDoctorToToggle(null);
      setNotice({ message: `${name} was ${nextState}.`, variant: "success" });
      await loadData();
    } catch (error) {
      setToggleError(error.message || "The doctor status could not be updated.");
    } finally {
      setTogglePending(false);
    }
  }

  return (
    <div className="grid gap-6">
      <header>
        <p className="text-xs font-bold tracking-[0.14em] text-teal-800">ADMINISTRATION</p>
        <h2 className="mt-2 text-section-title font-bold text-slate-900">Doctor management</h2>
        <p className="mt-2 text-slate-600">Create accounts, update profiles, and manage availability.</p>
      </header>

      {notice && <Alert variant={notice.variant}>{notice.message}</Alert>}
      {dataState.status === "loading" && <Spinner label="Loading doctor management..." />}
      {dataState.status === "error" && (
        <div className="grid gap-3">
          <Alert variant="error" title="Could not load doctor management.">
            {dataState.error.message}
          </Alert>
          <Button
            className="w-fit"
            onClick={() => setRequestVersion((version) => version + 1)}
            variant="secondary"
          >
            Retry
          </Button>
        </div>
      )}
      {dataState.status === "ready" && (
        <>
          <Card as="section">
            <h3 className="text-xl font-semibold text-slate-900" id="doctor-form-heading">
              {editingDoctor ? `Edit ${editingDoctor.full_name}` : "Add a doctor"}
            </h3>
            <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={submitDoctor}>
              <Input
                error={fieldErrors.full_name}
                label="Full name"
                maxLength={120}
                onChange={(event) => updateField("full_name", event.target.value)}
                required
                value={form.full_name}
              />
              <Input
                autoComplete="email"
                error={fieldErrors.email}
                label="Email address"
                maxLength={254}
                onChange={(event) => updateField("email", event.target.value)}
                required
                type="email"
                value={form.email}
              />
              {!editingDoctor && (
                <div className="sm:col-span-2">
                  <PasswordInput
                    allowSuggestion
                    error={fieldErrors.password}
                    hint="Use 12-128 characters with uppercase, lowercase, and a number."
                    label="Temporary password"
                    maxLength={128}
                    onChange={(event) => updateField("password", event.target.value)}
                    onValueChange={(value) => updateField("password", value)}
                    required
                    value={form.password}
                  />
                </div>
              )}
              <Input
                autoComplete="tel"
                error={fieldErrors.phone}
                label={<>Phone <span className="font-normal text-slate-500">(optional)</span></>}
                maxLength={32}
                onChange={(event) => updateField("phone", event.target.value)}
                type="tel"
                value={form.phone}
              />
              <Select
                error={fieldErrors.specialty_id}
                label="Specialty"
                onChange={(event) => updateField("specialty_id", event.target.value)}
                required
                value={form.specialty_id}
              >
                <option value="">Choose a specialty</option>
                {dataState.specialties.map((specialty) => (
                  <option key={specialty.id} value={specialty.id}>{specialty.name}</option>
                ))}
              </Select>
              <Input
                error={fieldErrors.consultation_fee}
                label={<>Consultation fee <span className="font-normal text-slate-500">(optional)</span></>}
                max="99999999.99"
                min="0"
                onChange={(event) => updateField("consultation_fee", event.target.value)}
                step="0.01"
                type="number"
                value={form.consultation_fee}
              />
              <Input
                error={fieldErrors.appointment_duration_minutes}
                label="Appointment duration (minutes)"
                max="240"
                min="5"
                onChange={(event) => updateField("appointment_duration_minutes", event.target.value)}
                required
                step="1"
                type="number"
                value={form.appointment_duration_minutes}
              />
              <label className="grid gap-1.5 sm:col-span-2">
                <span className="font-semibold text-slate-800">
                  Bio <span className="font-normal text-slate-500">(optional)</span>
                </span>
                <textarea
                  className="min-h-24 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600"
                  maxLength={5000}
                  onChange={(event) => updateField("bio", event.target.value)}
                  value={form.bio}
                />
                {fieldErrors.bio && <span className="text-sm font-medium text-red-700">{fieldErrors.bio}</span>}
              </label>
              {formError && <Alert className="sm:col-span-2" variant="error">{formError}</Alert>}
              <div className="flex flex-wrap gap-2 sm:col-span-2">
                <Button disabled={saving} type="submit">
                  {saving ? "Saving doctor..." : editingDoctor ? "Save changes" : "Save doctor"}
                </Button>
                {editingDoctor && (
                  <Button disabled={saving} onClick={resetForm} variant="secondary">
                    Cancel edit
                  </Button>
                )}
              </div>
            </form>
          </Card>

          <section className="grid gap-4" aria-labelledby="doctor-list-heading">
            <h3 className="text-xl font-semibold text-slate-900" id="doctor-list-heading">Doctors</h3>
            {dataState.doctors.length === 0 ? (
              <EmptyState title="No doctors yet.">Add the first doctor using the form above.</EmptyState>
            ) : (
              dataState.doctors.map((doctor) => (
                <Card as="article" className="grid gap-4 sm:flex sm:items-start sm:justify-between" key={doctor.id}>
                  <div className="grid gap-1">
                    <h4 className="text-lg font-semibold text-slate-900">{doctor.full_name}</h4>
                    <p className="text-slate-700">{doctor.specialty_name} · {doctor.email}</p>
                    <p className="text-sm text-slate-600">
                      {doctor.appointment_duration_minutes} minute appointments
                      {doctor.consultation_fee ? ` · ₹${doctor.consultation_fee}` : ""}
                    </p>
                    <span className={`w-fit rounded-full px-3 py-1 text-sm font-semibold ${doctor.is_active
                      ? "bg-teal-50 text-teal-900"
                      : "bg-slate-100 text-slate-700"}`}
                    >
                      {doctor.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => startEdit(doctor)} variant="secondary">Edit profile</Button>
                    <Link
                      className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-800 hover:bg-slate-50"
                      to={`/dashboard/admin/doctors/${doctor.id}/availability`}
                    >
                      Availability
                    </Link>
                    <Button onClick={() => {
                      setToggleError("");
                      setDoctorToToggle(doctor);
                    }} variant="secondary">
                      {doctor.is_active ? "Deactivate" : "Activate"}
                    </Button>
                  </div>
                </Card>
              ))
            )}
          </section>
        </>
      )}

      <Modal
        actions={(
          <>
            <Button disabled={togglePending} onClick={closeToggleDialog} variant="secondary">
              Keep current status
            </Button>
            <Button disabled={togglePending} onClick={confirmToggle} variant="danger">
              {togglePending ? "Updating..." : doctorToToggle?.is_active ? "Confirm deactivation" : "Confirm activation"}
            </Button>
          </>
        )}
        onClose={closeToggleDialog}
        open={Boolean(doctorToToggle)}
        title={doctorToToggle?.is_active ? "Deactivate doctor?" : "Activate doctor?"}
      >
        {doctorToToggle && (
          <p>
            {doctorToToggle.is_active ? "Deactivate" : "Activate"} {doctorToToggle.full_name}&apos;s account?
          </p>
        )}
        {toggleError && <Alert className="mt-4" variant="error">{toggleError}</Alert>}
      </Modal>
    </div>
  );
}
