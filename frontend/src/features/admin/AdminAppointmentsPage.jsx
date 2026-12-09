import { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, EmptyState, Input, Select, Spinner } from "../../components/ui";
import { Modal } from "../../components/Modal";
import { Pagination } from "../../components/Pagination";
import { ApiError, requestJson } from "../../lib/api";
import { isValidIsoDate } from "../../lib/dates";

const appointmentStatuses = [
  ["booked", "Booked"],
  ["cancelled", "Cancelled"],
  ["completed", "Completed"],
  ["no_show", "No-show"],
];

const statusLabels = Object.fromEntries(appointmentStatuses);

function validAppointmentsResponse(result) {
  return Array.isArray(result?.appointments)
    && isValidIsoDate(result.from_date)
    && isValidIsoDate(result.to_date)
    && typeof result.timezone === "string"
    && result.pagination
    && Number.isInteger(result.pagination.page)
    && Number.isInteger(result.pagination.pages)
    && Number.isInteger(result.pagination.total);
}

function formatAppointmentTime(value, timezone) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(value));
}

function AdminAppointmentCard({ appointment, timezone, onCancel }) {
  return (
    <Card as="article" className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold text-slate-900">{appointment.patient_name}</h3>
          <p className="mt-1 font-medium text-teal-800">
            Dr. {appointment.doctor_name} · {appointment.specialty_name}
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-800">
          {statusLabels[appointment.status] || appointment.status}
        </span>
      </div>
      <p className="font-medium text-slate-800">
        {formatAppointmentTime(appointment.start_at, timezone)}
      </p>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {appointment.patient_phone && (
          <div>
            <dt className="text-slate-600">Patient phone</dt>
            <dd className="mt-1 font-semibold text-slate-900">{appointment.patient_phone}</dd>
          </div>
        )}
        {appointment.reason && (
          <div>
            <dt className="text-slate-600">Reason</dt>
            <dd className="mt-1 font-semibold text-slate-900">{appointment.reason}</dd>
          </div>
        )}
        <div>
          <dt className="text-slate-600">Duration</dt>
          <dd className="mt-1 font-semibold text-slate-900">{appointment.duration_minutes} minutes</dd>
        </div>
        <div>
          <dt className="text-slate-600">Consultation fee</dt>
          <dd className="mt-1 font-semibold text-slate-900">
            {appointment.consultation_fee === null
              ? "Not listed"
              : `₹${appointment.consultation_fee}`}
          </dd>
        </div>
      </dl>
      {appointment.status === "booked" && (
        <Button className="w-fit" onClick={() => onCancel(appointment)} variant="danger">
          Cancel appointment
        </Button>
      )}
    </Card>
  );
}

export function AdminAppointmentsPage() {
  const requestSequence = useRef(0);
  const doctorRequestSequence = useRef(0);
  const initialFiltersLoaded = useRef(false);
  const [filters, setFilters] = useState({
    from: "",
    to: "",
    status: "",
    doctorId: "",
    query: "",
  });
  const [appliedFilters, setAppliedFilters] = useState(null);
  const [page, setPage] = useState(1);
  const [filterError, setFilterError] = useState("");
  const [doctorsState, setDoctorsState] = useState({ status: "loading", doctors: [], error: null });
  const [appointmentsState, setAppointmentsState] = useState({
    status: "loading",
    appointments: [],
    pagination: null,
    timezone: "",
    fromDate: "",
    toDate: "",
    error: null,
  });
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [notice, setNotice] = useState(null);
  const [appointmentToCancel, setAppointmentToCancel] = useState(null);
  const [cancelError, setCancelError] = useState("");
  const [cancelPending, setCancelPending] = useState(false);

  useEffect(() => {
    const sequence = ++doctorRequestSequence.current;
    const controller = new AbortController();
    setDoctorsState({ status: "loading", doctors: [], error: null });
    requestJson("/api/v1/admin/doctors", { signal: controller.signal })
      .then((result) => {
        if (!Array.isArray(result.doctors)) {
          throw new Error("The doctors response was invalid.");
        }
        if (sequence === doctorRequestSequence.current) {
          setDoctorsState({ status: "ready", doctors: result.doctors, error: null });
        }
      })
      .catch((error) => {
        if (sequence === doctorRequestSequence.current && error.name !== "AbortError") {
          setDoctorsState({ status: "error", doctors: [], error });
        }
      });
    return () => {
      controller.abort();
      if (sequence === doctorRequestSequence.current) {
        doctorRequestSequence.current += 1;
      }
    };
  }, []);

  useEffect(() => {
    const sequence = ++requestSequence.current;
    const controller = new AbortController();
    setAppointmentsState({
      status: "loading",
      appointments: [],
      pagination: null,
      timezone: "",
      fromDate: "",
      toDate: "",
      error: null,
    });

    const params = new URLSearchParams();
    if (appliedFilters) {
      params.set("from", appliedFilters.from);
      params.set("to", appliedFilters.to);
      if (appliedFilters.status) params.set("status", appliedFilters.status);
      if (appliedFilters.doctorId) params.set("doctor_id", appliedFilters.doctorId);
      if (appliedFilters.query) params.set("q", appliedFilters.query);
    }
    params.set("page", String(page));

    requestJson(`/api/v1/admin/appointments?${params}`, { signal: controller.signal })
      .then((result) => {
        if (!validAppointmentsResponse(result)) {
          throw new Error("The admin appointments response was invalid.");
        }
        if (sequence !== requestSequence.current) {
          return;
        }
        setAppointmentsState({
          status: "ready",
          appointments: result.appointments,
          pagination: result.pagination,
          timezone: result.timezone,
          fromDate: result.from_date,
          toDate: result.to_date,
          error: null,
        });
        if (!initialFiltersLoaded.current) {
          initialFiltersLoaded.current = true;
          setFilters((current) => ({
            ...current,
            from: current.from || result.from_date,
            to: current.to || result.to_date,
          }));
        }
      })
      .catch((error) => {
        if (sequence === requestSequence.current && error.name !== "AbortError") {
          setAppointmentsState({
            status: "error",
            appointments: [],
            pagination: null,
            timezone: "",
            fromDate: "",
            toDate: "",
            error,
          });
        }
      });

    return () => {
      controller.abort();
      if (sequence === requestSequence.current) {
        requestSequence.current += 1;
      }
    };
  }, [appliedFilters, page, refreshVersion]);

  function updateFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
    setFilterError("");
  }

  function submitFilters(event) {
    event.preventDefault();
    if (!isValidIsoDate(filters.from) || !isValidIsoDate(filters.to)) {
      setFilterError("Choose a valid start and end date.");
      return;
    }
    if (filters.from > filters.to) {
      setFilterError("The start date must not be after the end date.");
      return;
    }
    setFilterError("");
    setNotice(null);
    setPage(1);
    setAppliedFilters({
      from: filters.from,
      to: filters.to,
      status: filters.status,
      doctorId: filters.doctorId,
      query: filters.query.trim(),
    });
  }

  function closeCancelDialog() {
    if (!cancelPending) {
      setAppointmentToCancel(null);
      setCancelError("");
    }
  }

  async function confirmCancel() {
    if (!appointmentToCancel || cancelPending) {
      return;
    }
    setCancelPending(true);
    setCancelError("");
    try {
      const result = await requestJson(
        `/api/v1/appointments/${appointmentToCancel.id}/cancel`,
        { method: "POST" },
      );
      if (!result?.appointment || typeof result.message !== "string") {
        throw new Error("The cancellation response was invalid.");
      }
      setAppointmentToCancel(null);
      setNotice({ message: result.message, variant: "success" });
      setRefreshVersion((version) => version + 1);
    } catch (error) {
      if (error instanceof ApiError && [404, 409].includes(error.status)) {
        setAppointmentToCancel(null);
        setNotice({ message: error.message, variant: "error" });
        setRefreshVersion((version) => version + 1);
      } else {
        setCancelError(error.message || "The appointment could not be cancelled.");
      }
    } finally {
      setCancelPending(false);
    }
  }

  return (
    <div className="grid gap-6">
      <header>
        <p className="text-xs font-bold tracking-[0.14em] text-teal-800">ADMINISTRATION</p>
        <h2 className="mt-2 text-section-title font-bold text-slate-900">Appointment management</h2>
        <p className="mt-2 text-slate-600">Search, filter, and manage clinic appointments.</p>
      </header>

      <form className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-3" onSubmit={submitFilters}>
        <Input
          label="From"
          onChange={(event) => updateFilter("from", event.target.value)}
          required
          type="date"
          value={filters.from}
        />
        <Input
          label="To"
          onChange={(event) => updateFilter("to", event.target.value)}
          required
          type="date"
          value={filters.to}
        />
        <Select label="Status" onChange={(event) => updateFilter("status", event.target.value)} value={filters.status}>
          <option value="">All statuses</option>
          {appointmentStatuses.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </Select>
        <Select
          label="Doctor"
          onChange={(event) => updateFilter("doctorId", event.target.value)}
          value={filters.doctorId}
        >
          <option value="">All doctors</option>
          {doctorsState.doctors.map((doctor) => (
            <option key={doctor.id} value={doctor.id}>{doctor.full_name}</option>
          ))}
        </Select>
        <Input
          label="Patient or doctor name"
          maxLength={100}
          onChange={(event) => updateFilter("query", event.target.value)}
          type="search"
          value={filters.query}
        />
        <div className="flex items-end">
          <Button type="submit">Apply filters</Button>
        </div>
        {filterError && <Alert className="sm:col-span-2 lg:col-span-3" variant="error">{filterError}</Alert>}
        {doctorsState.status === "error" && (
          <Alert className="sm:col-span-2 lg:col-span-3" variant="error">
            Could not load doctor filter options: {doctorsState.error.message}
          </Alert>
        )}
      </form>

      {notice && <Alert variant={notice.variant}>{notice.message}</Alert>}
      {appointmentsState.status === "loading" && <Spinner label="Loading appointments..." />}
      {appointmentsState.status === "error" && (
        <div className="grid gap-3">
          <Alert variant="error" title="Could not load appointments.">
            {appointmentsState.error.message}
          </Alert>
          <Button
            className="w-fit"
            onClick={() => setRefreshVersion((version) => version + 1)}
            variant="secondary"
          >
            Retry
          </Button>
        </div>
      )}
      {appointmentsState.status === "ready" && (
        <>
          <p className="text-sm text-slate-600">
            Showing appointments from {appointmentsState.fromDate} through {appointmentsState.toDate}
            {" "}({appointmentsState.timezone}). {appointmentsState.pagination.total} total.
          </p>
          {appointmentsState.appointments.length === 0 ? (
            <EmptyState title="No appointments match these filters." />
          ) : (
            <section className="grid gap-4" aria-label="Admin appointments">
              {appointmentsState.appointments.map((appointment) => (
                <AdminAppointmentCard
                  appointment={appointment}
                  key={appointment.id}
                  onCancel={(item) => {
                    setCancelError("");
                    setAppointmentToCancel(item);
                  }}
                  timezone={appointmentsState.timezone}
                />
              ))}
            </section>
          )}
          <Pagination
            currentPage={appointmentsState.pagination.page}
            label="Appointment pages"
            onPageChange={setPage}
            totalPages={appointmentsState.pagination.pages}
          />
        </>
      )}

      <Modal
        actions={(
          <>
            <Button disabled={cancelPending} onClick={closeCancelDialog} variant="secondary">
              Keep appointment
            </Button>
            <Button disabled={cancelPending} onClick={confirmCancel} variant="danger">
              {cancelPending ? "Cancelling..." : "Confirm cancellation"}
            </Button>
          </>
        )}
        onClose={closeCancelDialog}
        open={Boolean(appointmentToCancel)}
        title="Cancel appointment?"
      >
        {appointmentToCancel && (
          <p>
            Cancel appointment #{appointmentToCancel.id} for {appointmentToCancel.patient_name} with{" "}
            Dr. {appointmentToCancel.doctor_name} on{" "}
            {formatAppointmentTime(appointmentToCancel.start_at, appointmentsState.timezone)}?
          </p>
        )}
        {cancelError && <Alert className="mt-4" variant="error">{cancelError}</Alert>}
      </Modal>
    </div>
  );
}
