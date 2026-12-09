import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { Alert, Button, Card, EmptyState, Input, Spinner } from "../../components/ui";
import { Modal } from "../../components/Modal";
import { Pagination } from "../../components/Pagination";
import { ApiError, requestJson } from "../../lib/api";
import { isValidIsoDate } from "../../lib/dates";

const appointmentStatuses = ["booked", "cancelled", "completed", "no_show"];

const statusLabels = {
  booked: "Booked",
  cancelled: "Cancelled",
  completed: "Completed",
  no_show: "No-show",
};

const statusClasses = {
  booked: "bg-teal-50 text-teal-900",
  cancelled: "bg-slate-100 text-slate-700",
  completed: "bg-blue-50 text-blue-900",
  no_show: "bg-amber-50 text-amber-900",
};

function getPage(search) {
  const value = Number(new URLSearchParams(search).get("page"));
  return Number.isSafeInteger(value) && value > 0 ? value : 1;
}

function getStatus(value) {
  return appointmentStatuses.includes(value) ? value : "";
}

function formatAppointmentTime(value, timezone) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(value));
}

function validListResponse(result) {
  return Array.isArray(result?.appointments)
    && isValidIsoDate(result.date)
    && typeof result.timezone === "string"
    && result.timezone.length > 0
    && result.pagination
    && Number.isInteger(result.pagination.page)
    && Number.isInteger(result.pagination.pages)
    && Number.isInteger(result.pagination.total);
}

function DoctorAppointmentCard({ appointment, timezone, onChooseStatus }) {
  const status = statusLabels[appointment.status] || appointment.status;
  const statusClass = statusClasses[appointment.status] || "bg-slate-100 text-slate-700";
  const canUpdateStatus = appointment.status === "booked"
    && new Date(appointment.start_at).getTime() <= Date.now();

  return (
    <Card as="article" className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold text-slate-900">{appointment.patient_name}</h3>
          <p className="mt-1 font-medium text-slate-700">
            {formatAppointmentTime(appointment.start_at, timezone)}
          </p>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${statusClass}`}>
          {status}
        </span>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {appointment.patient_phone && (
          <div>
            <dt className="text-slate-600">Patient phone</dt>
            <dd className="mt-1 font-semibold text-slate-900">{appointment.patient_phone}</dd>
          </div>
        )}
        {appointment.reason && (
          <div>
            <dt className="text-slate-600">Reason for visit</dt>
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
      {canUpdateStatus && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => onChooseStatus(appointment, "completed")}>
            Mark completed
          </Button>
          <Button onClick={() => onChooseStatus(appointment, "no_show")} variant="secondary">
            Mark no-show
          </Button>
        </div>
      )}
      {appointment.status === "booked" && !canUpdateStatus && (
        <p className="text-sm text-slate-600">Status updates are available after the appointment starts.</p>
      )}
    </Card>
  );
}

export function DoctorAppointmentsPage() {
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const requestSequence = useRef(0);
  const loadedQuery = useRef(null);
  const [appointmentsState, setAppointmentsState] = useState({
    status: "loading",
    appointments: [],
    pagination: null,
    date: "",
    timezone: "",
    error: null,
  });
  const [dateDraft, setDateDraft] = useState(() => {
    const date = new URLSearchParams(location.search).get("date");
    return isValidIsoDate(date) ? date : "";
  });
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [notice, setNotice] = useState(null);
  const [statusAction, setStatusAction] = useState(null);
  const [actionError, setActionError] = useState("");
  const [actionPending, setActionPending] = useState(false);

  const params = new URLSearchParams(location.search);
  const requestedDate = params.get("date");
  const date = isValidIsoDate(requestedDate) ? requestedDate : "";
  const requestedStatus = params.get("status");
  const status = getStatus(requestedStatus);
  const page = getPage(location.search);

  useEffect(() => {
    setDateDraft(date);
  }, [date]);

  useEffect(() => {
    const queryKey = `${date || "default"}|${status}|${page}|${refreshVersion}`;
    if (loadedQuery.current === queryKey) {
      return undefined;
    }

    const sequence = ++requestSequence.current;
    const controller = new AbortController();
    setAppointmentsState({
      status: "loading",
      appointments: [],
      pagination: null,
      date: "",
      timezone: "",
      error: null,
    });

    const query = new URLSearchParams();
    if (date) query.set("date", date);
    if (status) query.set("status", status);
    query.set("page", String(page));

    requestJson(`/api/v1/doctor/appointments?${query}`, { signal: controller.signal })
      .then((result) => {
        if (!validListResponse(result)) {
          throw new Error("The doctor appointments response was invalid.");
        }
        if (sequence !== requestSequence.current) {
          return;
        }
        loadedQuery.current = `${result.date}|${status}|${page}|${refreshVersion}`;
        setAppointmentsState({
          status: "ready",
          appointments: result.appointments,
          pagination: result.pagination,
          date: result.date,
          timezone: result.timezone,
          error: null,
        });
        setDateDraft(result.date);

        const normalizedParams = new URLSearchParams(location.search);
        normalizedParams.set("date", result.date);
        normalizedParams.set("page", String(page));
        if (status) normalizedParams.set("status", status);
        else normalizedParams.delete("status");
        if (normalizedParams.toString() !== new URLSearchParams(location.search).toString()) {
          setSearchParams(normalizedParams, { replace: true });
        }
      })
      .catch((error) => {
        if (sequence === requestSequence.current && error.name !== "AbortError") {
          setAppointmentsState({
            status: "error",
            appointments: [],
            pagination: null,
            date: "",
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
  }, [date, location.search, page, setSearchParams, status, refreshVersion]);

  const closeStatusDialog = useCallback(() => {
    if (!actionPending) {
      setStatusAction(null);
      setActionError("");
    }
  }, [actionPending]);

  function updateFilter(key, value) {
    const nextParams = new URLSearchParams(location.search);
    if (appointmentsState.date) nextParams.set("date", appointmentsState.date);
    if (value) nextParams.set(key, value);
    else nextParams.delete(key);
    nextParams.set("page", "1");
    setSearchParams(nextParams);
  }

  function changePage(nextPage) {
    const nextParams = new URLSearchParams(location.search);
    if (appointmentsState.date) nextParams.set("date", appointmentsState.date);
    if (status) nextParams.set("status", status);
    else nextParams.delete("status");
    nextParams.set("page", String(nextPage));
    setSearchParams(nextParams);
  }

  function submitDate(event) {
    event.preventDefault();
    if (!isValidIsoDate(dateDraft)) {
      return;
    }
    updateFilter("date", dateDraft);
  }

  function chooseStatusAction(appointment, nextStatus) {
    setActionError("");
    setStatusAction({ appointment, nextStatus });
  }

  async function confirmStatusAction() {
    if (!statusAction || actionPending) {
      return;
    }
    setActionPending(true);
    setActionError("");
    try {
      const result = await requestJson(
        `/api/v1/doctor/appointments/${statusAction.appointment.id}/status`,
        { method: "PATCH", body: { status: statusAction.nextStatus } },
      );
      if (!result?.appointment || typeof result.message !== "string") {
        throw new Error("The appointment status response was invalid.");
      }
      setStatusAction(null);
      setNotice({ message: result.message, variant: "success" });
      setRefreshVersion((version) => version + 1);
    } catch (error) {
      if (error instanceof ApiError && [404, 409].includes(error.status)) {
        setStatusAction(null);
        setNotice({ message: error.message, variant: "error" });
        setRefreshVersion((version) => version + 1);
      } else {
        setActionError(error.message || "The appointment status could not be updated.");
      }
    } finally {
      setActionPending(false);
    }
  }

  return (
    <div className="grid gap-6">
      <header>
        <p className="text-xs font-bold tracking-[0.14em] text-teal-800">DOCTOR DASHBOARD</p>
        <h2 className="mt-2 text-section-title font-bold text-slate-900">Appointments</h2>
        <p className="mt-2 text-slate-600">Review your schedule and update completed visits.</p>
      </header>

      <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={submitDate}>
        <Input
          className="sm:max-w-xs"
          label="Appointment date"
          onChange={(event) => setDateDraft(event.target.value)}
          required
          type="date"
          value={dateDraft}
        />
        <Button type="submit">Show appointments</Button>
      </form>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter appointments by status">
        {[
          ["", "All"],
          ["booked", "Booked"],
          ["cancelled", "Cancelled"],
          ["completed", "Completed"],
          ["no_show", "No-show"],
        ].map(([value, label]) => (
          <Button
            aria-pressed={status === value}
            className={status === value ? "ring-2 ring-teal-300 ring-offset-2" : ""}
            key={value || "all"}
            onClick={() => updateFilter("status", value)}
            variant={status === value ? "primary" : "secondary"}
          >
            {label}
          </Button>
        ))}
      </div>

      {notice && <Alert variant={notice.variant}>{notice.message}</Alert>}
      {appointmentsState.status === "loading" && (
        <Spinner label="Loading doctor appointments..." />
      )}
      {appointmentsState.status === "error" && (
        <div className="grid gap-3">
          <Alert variant="error" title="Could not load doctor appointments.">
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
            {appointmentsState.pagination.total === 1 ? "" : "s"} on {appointmentsState.date}.
          </p>
          {appointmentsState.appointments.length === 0 ? (
            <EmptyState title="No appointments on this date.">
              Try another date or status filter.
            </EmptyState>
          ) : (
            <section className="grid gap-4" aria-label="Doctor appointments">
              {appointmentsState.appointments.map((appointment) => (
                <DoctorAppointmentCard
                  appointment={appointment}
                  key={appointment.id}
                  onChooseStatus={chooseStatusAction}
                  timezone={appointmentsState.timezone}
                />
              ))}
            </section>
          )}
          <Pagination
            currentPage={appointmentsState.pagination.page}
            disabled={false}
            label="Appointment pages"
            onPageChange={changePage}
            totalPages={appointmentsState.pagination.pages}
          />
        </>
      )}

      <Modal
        actions={(
          <>
            <Button disabled={actionPending} onClick={closeStatusDialog} variant="secondary">
              Keep current status
            </Button>
            <Button disabled={actionPending} onClick={confirmStatusAction}>
              {actionPending ? "Updating..." : "Confirm status"}
            </Button>
          </>
        )}
        onClose={closeStatusDialog}
        open={Boolean(statusAction)}
        title="Update appointment status?"
      >
        {statusAction && (
          <p>
            Mark {statusAction.appointment.patient_name}&apos;s appointment as{" "}
            {statusLabels[statusAction.nextStatus]}?
          </p>
        )}
        {actionError && <Alert className="mt-4" variant="error">{actionError}</Alert>}
      </Modal>
    </div>
  );
}
