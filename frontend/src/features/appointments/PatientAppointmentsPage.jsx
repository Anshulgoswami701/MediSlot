import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Alert, Button, Card, EmptyState, Input, Spinner } from "../../components/ui";
import { Modal } from "../../components/Modal";
import { Pagination } from "../../components/Pagination";
import { requestJson } from "../../lib/api";
import { getLocalDateString } from "../../lib/dates";

const statusLabels = {
  booked: "Booked",
  cancelled: "Cancelled",
  completed: "Completed",
  no_show: "No show",
};

const statusClasses = {
  booked: "bg-teal-50 text-teal-900",
  cancelled: "bg-slate-100 text-slate-700",
  completed: "bg-blue-50 text-blue-900",
  no_show: "bg-amber-50 text-amber-900",
};

function formatAppointmentTime(value, timezone) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(value));
}

function formatFee(fee) {
  if (fee === null) {
    return "Not listed";
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(fee));
}

function listPage(search) {
  const page = Number(new URLSearchParams(search).get("page"));
  return Number.isInteger(page) && page > 0 ? page : 1;
}

function RescheduleForm({ appointment, onRescheduled }) {
  const panelId = `reschedule-${appointment.id}`;
  const requestSequence = useRef(0);
  const controller = useRef(null);
  const [date, setDate] = useState(appointment.start_at.slice(0, 10));
  const [availability, setAvailability] = useState({
    status: "idle",
    slots: [],
    timezone: "",
    error: null,
  });
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => () => {
    requestSequence.current += 1;
    controller.current?.abort();
  }, []);

  function changeDate(value) {
    setDate(value);
    setSelectedSlot(null);
    requestSequence.current += 1;
    controller.current?.abort();
    setAvailability({ status: "idle", slots: [], timezone: "", error: null });
  }

  async function findTimes(event) {
    event.preventDefault();
    const sequence = ++requestSequence.current;
    controller.current?.abort();
    controller.current = new AbortController();
    setAvailability({ status: "loading", slots: [], timezone: "", error: null });
    setSelectedSlot(null);

    try {
      const result = await requestJson(
        `/api/v1/doctors/${appointment.doctor_id}/availability?date=${encodeURIComponent(date)}`,
        { signal: controller.current.signal },
      );
      if (!Array.isArray(result.slots) || typeof result.timezone !== "string") {
        throw new Error("The availability response was invalid.");
      }
      if (sequence === requestSequence.current) {
        setAvailability({
          status: "ready",
          slots: result.slots,
          timezone: result.timezone,
          error: null,
        });
      }
    } catch (error) {
      if (sequence === requestSequence.current && error.name !== "AbortError") {
        setAvailability({ status: "error", slots: [], timezone: "", error });
      }
    }
  }

  async function confirmReschedule() {
    if (!selectedSlot || submitting) {
      return;
    }
    setSubmitting(true);
    setAvailability((current) => ({ ...current, error: null }));
    try {
      const result = await requestJson(`/api/v1/appointments/${appointment.id}`, {
        method: "PATCH",
        body: { start_at: selectedSlot.start_at },
      });
      if (!result?.appointment || typeof result.message !== "string") {
        throw new Error("The reschedule response was invalid.");
      }
      onRescheduled(result.message);
    } catch (error) {
      setAvailability((current) => ({ ...current, error }));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      className="mt-4 grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
      aria-labelledby={panelId}
    >
      <h3 className="font-semibold text-slate-900" id={panelId}>
        Reschedule with {appointment.doctor_name}
      </h3>
      <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={findTimes}>
        <Input
          className="sm:max-w-xs"
          label="New appointment date"
          min={getLocalDateString()}
          onChange={(event) => changeDate(event.target.value)}
          required
          type="date"
          value={date}
        />
        <Button disabled={availability.status === "loading"} type="submit" variant="secondary">
          {availability.status === "loading" ? "Loading times..." : "Find new times"}
        </Button>
      </form>
      {availability.timezone && (
        <p className="text-sm text-slate-600">Times are shown in {availability.timezone}.</p>
      )}
      {availability.status === "loading" && <Spinner label="Loading available times..." />}
      {availability.status === "error" && (
        <Alert variant="error">{availability.error.message}</Alert>
      )}
      {availability.status === "ready" && availability.slots.length === 0 && (
        <EmptyState title="No available times on this date.">Try another date.</EmptyState>
      )}
      {availability.status === "ready" && availability.slots.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
          {availability.slots.map((slot) => (
            <Button
              aria-pressed={selectedSlot?.start_at === slot.start_at}
              className={selectedSlot?.start_at === slot.start_at ? "ring-2 ring-teal-300 ring-offset-2" : ""}
              key={slot.start_at}
              onClick={() => setSelectedSlot(slot)}
              variant={selectedSlot?.start_at === slot.start_at ? "primary" : "secondary"}
            >
              {slot.start_time}
            </Button>
          ))}
        </div>
      )}
      {availability.error && availability.status === "ready" && (
        <Alert variant="error">{availability.error.message}</Alert>
      )}
      {selectedSlot && (
        <div className="grid gap-3">
          <p className="text-sm text-slate-700">
            New time: {date} · {selectedSlot.start_time} ({availability.timezone})
          </p>
          <Button disabled={submitting} onClick={confirmReschedule}>
            {submitting ? "Rescheduling..." : "Confirm new time"}
          </Button>
        </div>
      )}
    </section>
  );
}

function AppointmentCard({ appointment, period, timezone, onCancel, onRescheduled }) {
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const rescheduleId = `appointment-reschedule-${appointment.id}`;
  const canManage = period === "upcoming" && appointment.status === "booked";

  return (
    <Card as="article" className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{appointment.doctor_name}</h2>
          <p className="mt-1 font-medium text-teal-800">{appointment.specialty_name}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${statusClasses[appointment.status] || "bg-slate-100 text-slate-700"}`}>
          {statusLabels[appointment.status] || appointment.status}
        </span>
      </div>
      <p className="font-medium text-slate-800">
        {formatAppointmentTime(appointment.start_at, timezone)}
      </p>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-slate-600">Duration</dt>
          <dd className="mt-1 font-semibold text-slate-900">{appointment.duration_minutes} minutes</dd>
        </div>
        <div>
          <dt className="text-slate-600">Consultation fee</dt>
          <dd className="mt-1 font-semibold text-slate-900">{formatFee(appointment.consultation_fee)}</dd>
        </div>
      </dl>
      {appointment.reason && (
        <p className="text-sm text-slate-700">
          <span className="font-semibold">Reason:</span> {appointment.reason}
        </p>
      )}
      <a
        className="w-fit font-semibold text-teal-800 hover:underline"
        href={`/api/v1/appointments/${appointment.id}/receipt.pdf`}
      >
        Download PDF receipt
      </a>
      {canManage && (
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          <Button
            aria-controls={rescheduleId}
            aria-expanded={rescheduleOpen}
            onClick={() => setRescheduleOpen((open) => !open)}
            variant="secondary"
          >
            {rescheduleOpen ? "Close rescheduling" : "Reschedule"}
          </Button>
          <Button onClick={() => onCancel(appointment)} variant="danger">
            Cancel appointment
          </Button>
        </div>
      )}
      {canManage && (
        <div id={rescheduleId} hidden={!rescheduleOpen}>
          {rescheduleOpen && (
            <RescheduleForm
              appointment={appointment}
              onRescheduled={(message) => {
                setRescheduleOpen(false);
                onRescheduled(message);
              }}
            />
          )}
        </div>
      )}
    </Card>
  );
}

export function PatientAppointmentsPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestSequence = useRef(0);
  const [appointmentsState, setAppointmentsState] = useState({
    status: "loading",
    appointments: [],
    pagination: null,
    timezone: "",
    error: null,
  });
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [notice, setNotice] = useState(null);
  const [appointmentToCancel, setAppointmentToCancel] = useState(null);
  const [cancelError, setCancelError] = useState("");
  const [cancelPending, setCancelPending] = useState(false);
  const period = searchParams.get("period") === "past" ? "past" : "upcoming";
  const page = listPage(location.search);

  useEffect(() => {
    const sequence = ++requestSequence.current;
    const controller = new AbortController();
    setAppointmentsState({
      status: "loading",
      appointments: [],
      pagination: null,
      timezone: "",
      error: null,
    });

    requestJson(`/api/v1/appointments?period=${period}&page=${page}`, {
      signal: controller.signal,
    })
      .then((result) => {
        if (
          !Array.isArray(result.appointments)
          || !result.pagination
          || typeof result.timezone !== "string"
        ) {
          throw new Error("The appointments response was invalid.");
        }
        if (sequence === requestSequence.current) {
          setAppointmentsState({
            status: "ready",
            appointments: result.appointments,
            pagination: result.pagination,
            timezone: result.timezone,
            error: null,
          });
        }
      })
      .catch((error) => {
        if (sequence === requestSequence.current && error.name !== "AbortError") {
          setAppointmentsState({
            status: "error",
            appointments: [],
            pagination: null,
            timezone: "",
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
  }, [page, period, refreshVersion]);

  const closeCancelDialog = useCallback(() => {
    if (!cancelPending) {
      setAppointmentToCancel(null);
      setCancelError("");
    }
  }, [cancelPending]);

  function changePeriod(nextPeriod) {
    const params = new URLSearchParams(location.search);
    params.set("period", nextPeriod);
    params.set("page", "1");
    setSearchParams(params);
  }

  function changePage(nextPage) {
    const params = new URLSearchParams(location.search);
    params.set("period", period);
    params.set("page", String(nextPage));
    setSearchParams(params);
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
      setNotice({ message: result.message, variant: "success" });
      setAppointmentToCancel(null);
      setRefreshVersion((version) => version + 1);
    } catch (error) {
      setCancelError(error.message || "The appointment could not be cancelled.");
    } finally {
      setCancelPending(false);
    }
  }

  function completeReschedule(message) {
    setNotice({ message, variant: "success" });
    setRefreshVersion((version) => version + 1);
  }

  return (
    <div className="grid gap-6">
      <header>
        <p className="text-xs font-bold tracking-[0.14em] text-teal-800">YOUR CARE, ALL IN ONE PLACE</p>
        <h2 className="mt-2 text-section-title font-bold text-slate-900">My appointments</h2>
        <p className="mt-2 text-slate-600">Review, cancel, or reschedule your clinic visits.</p>
      </header>
      {notice && <Alert variant={notice.variant}>{notice.message}</Alert>}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Appointment period">
        {[
          ["upcoming", "Upcoming"],
          ["past", "Past & cancelled"],
        ].map(([value, label]) => (
          <Button
            aria-selected={period === value}
            className={period === value ? "ring-2 ring-teal-300 ring-offset-2" : ""}
            key={value}
            onClick={() => changePeriod(value)}
            role="tab"
            tabIndex={period === value ? 0 : -1}
            variant={period === value ? "primary" : "secondary"}
          >
            {label}
          </Button>
        ))}
      </div>
      {appointmentsState.status === "loading" && (
        <Spinner label="Loading your appointments..." />
      )}
      {appointmentsState.status === "error" && (
        <div className="grid gap-3">
          <Alert variant="error" title="Could not load your appointments.">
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
            Times are shown in {appointmentsState.timezone}.{" "}
            {appointmentsState.pagination.total} appointment
            {appointmentsState.pagination.total === 1 ? "" : "s"}.
          </p>
          {appointmentsState.appointments.length === 0 ? (
            <EmptyState
              title={period === "upcoming"
                ? "You have no upcoming appointments."
                : "No past or cancelled appointments to show."}
            >
              {period === "upcoming"
                ? "Find a doctor to book your first visit."
                : "Your appointment history will appear here."}
            </EmptyState>
          ) : (
            <section className="grid gap-4" aria-label="Appointments">
              {appointmentsState.appointments.map((appointment) => (
                <AppointmentCard
                  appointment={appointment}
                  key={appointment.id}
                  onCancel={(item) => {
                    setCancelError("");
                    setAppointmentToCancel(item);
                  }}
                  onRescheduled={completeReschedule}
                  period={period}
                  timezone={appointmentsState.timezone}
                />
              ))}
            </section>
          )}
          <Pagination
            currentPage={appointmentsState.pagination.page}
            label="Appointment pages"
            onPageChange={changePage}
            totalPages={appointmentsState.pagination.pages}
          />
        </>
      )}
      <Link className="w-fit font-semibold text-teal-800 hover:underline" to="/">
        Find another doctor
      </Link>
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
            Cancel your appointment with {appointmentToCancel.doctor_name} on{" "}
            {formatAppointmentTime(appointmentToCancel.start_at, appointmentsState.timezone)}?
          </p>
        )}
        {cancelError && (
          <Alert className="mt-4" variant="error">{cancelError}</Alert>
        )}
      </Modal>
    </div>
  );
}
