import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { Modal } from "../../components/Modal";
import { Alert, Button, Card, EmptyState, Input, PageHeader, Spinner } from "../../components/ui";
import { ApiError, requestJson } from "../../lib/api";
import { getLocalDateString, isValidIsoDate } from "../../lib/dates";
import { authLink } from "../auth/returnUrl";

function initialDate(search) {
  const requestedDate = new URLSearchParams(search).get("date");
  const today = getLocalDateString();
  return isValidIsoDate(requestedDate) && requestedDate >= today ? requestedDate : today;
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

function formatAppointmentTime(value, timezone) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: timezone,
  }).format(new Date(value));
}

export function DoctorProfilePage() {
  const { doctorId } = useParams();
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const auth = useAuth();
  const doctorRequestSequence = useRef(0);
  const slotsRequestSequence = useRef(0);
  const [doctorState, setDoctorState] = useState({ status: "loading", doctor: null, error: null });
  const [dateDraft, setDateDraft] = useState(() => initialDate(location.search));
  const [availability, setAvailability] = useState({
    status: "loading",
    timezone: "",
    slots: [],
    error: null,
  });
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [refreshAvailability, setRefreshAvailability] = useState(0);
  const [bookingDialogOpen, setBookingDialogOpen] = useState(false);
  const [bookingPending, setBookingPending] = useState(false);
  const [bookingError, setBookingError] = useState("");
  const [bookingConfirmation, setBookingConfirmation] = useState(null);
  const activeDate = initialDate(location.search);

  useEffect(() => {
    const sequence = ++doctorRequestSequence.current;
    const controller = new AbortController();
    setDoctorState({ status: "loading", doctor: null, error: null });

    if (!/^\d+$/.test(doctorId || "")) {
      setDoctorState({
        status: "error",
        doctor: null,
        error: new Error("Doctor not found."),
      });
      return () => controller.abort();
    }

    requestJson(`/api/v1/doctors/${doctorId}`, { signal: controller.signal })
      .then((response) => {
        if (!response.doctor) {
          throw new Error("The doctor profile response was invalid.");
        }
        if (sequence === doctorRequestSequence.current) {
          setDoctorState({ status: "ready", doctor: response.doctor, error: null });
        }
      })
      .catch((error) => {
        if (sequence === doctorRequestSequence.current && error.name !== "AbortError") {
          setDoctorState({ status: "error", doctor: null, error });
        }
      });

    return () => {
      controller.abort();
      if (sequence === doctorRequestSequence.current) {
        doctorRequestSequence.current += 1;
      }
    };
  }, [doctorId]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const requestedDate = params.get("date");
    const today = getLocalDateString();
    const nextDate = isValidIsoDate(requestedDate) && requestedDate >= today
      ? requestedDate
      : today;
    setDateDraft(nextDate);
    if (requestedDate !== nextDate) {
      params.set("date", nextDate);
      params.delete("start_at");
      setSearchParams(params, { replace: true });
    }
  }, [location.search, setSearchParams]);

  useEffect(() => {
    const sequence = ++slotsRequestSequence.current;
    const controller = new AbortController();
    const preferredStartAt = new URLSearchParams(location.search).get("start_at");
    setAvailability({ status: "loading", timezone: "", slots: [], error: null });
    setSelectedSlot(null);

    if (!/^\d+$/.test(doctorId || "")) {
      setAvailability({
        status: "error",
        timezone: "",
        slots: [],
        error: new Error("Doctor not found."),
      });
      return () => controller.abort();
    }

    requestJson(
      `/api/v1/doctors/${doctorId}/availability?date=${encodeURIComponent(activeDate)}`,
      { signal: controller.signal },
    )
      .then((response) => {
        if (!Array.isArray(response.slots) || typeof response.timezone !== "string") {
          throw new Error("The doctor availability response was invalid.");
        }
        if (sequence !== slotsRequestSequence.current) {
          return;
        }
        setAvailability({
          status: "ready",
          timezone: response.timezone,
          slots: response.slots,
          error: null,
        });
        const restoredSlot = response.slots.find((slot) => slot.start_at === preferredStartAt);
        setSelectedSlot(restoredSlot || null);
        if (preferredStartAt && !restoredSlot) {
          const params = new URLSearchParams(location.search);
          params.delete("start_at");
          params.set("date", activeDate);
          setSearchParams(params, { replace: true });
        }
      })
      .catch((error) => {
        if (sequence === slotsRequestSequence.current && error.name !== "AbortError") {
          setAvailability({ status: "error", timezone: "", slots: [], error });
        }
      });

    return () => {
      controller.abort();
      if (sequence === slotsRequestSequence.current) {
        slotsRequestSequence.current += 1;
      }
    };
  }, [activeDate, doctorId, refreshAvailability]);

  function submitDate(event) {
    event.preventDefault();
    const params = new URLSearchParams(location.search);
    params.set("date", dateDraft);
    params.delete("start_at");
    setSelectedSlot(null);
    if (dateDraft === activeDate) setRefreshAvailability((version) => version + 1);
    setSearchParams(params, { replace: true });
  }

  function selectSlot(slot) {
    setSelectedSlot(slot);
    setBookingConfirmation(null);
    setBookingError("");
    const params = new URLSearchParams(location.search);
    params.set("date", activeDate);
    params.set("start_at", slot.start_at);
    setSearchParams(params, { replace: true });
  }

  const closeBookingDialog = useCallback(() => {
    if (!bookingPending) {
      setBookingDialogOpen(false);
    }
  }, [bookingPending]);

  async function confirmBooking() {
    if (
      !selectedSlot
      || auth.status !== "authenticated"
      || auth.user.role !== "patient"
      || bookingPending
    ) {
      return;
    }

    setBookingPending(true);
    setBookingError("");
    try {
      const result = await requestJson("/api/v1/appointments", {
        method: "POST",
        body: {
          doctor_id: Number(doctorId),
          start_at: selectedSlot.start_at,
        },
      });
      if (!result?.appointment || typeof result.message !== "string") {
        throw new Error("The booking response was invalid.");
      }
      setBookingConfirmation({
        appointment: result.appointment,
        message: result.message,
        timezone: availability.timezone,
      });
      setSelectedSlot(null);
      setBookingDialogOpen(false);
      const params = new URLSearchParams(location.search);
      params.set("date", activeDate);
      params.delete("start_at");
      setSearchParams(params, { replace: true });
      setRefreshAvailability((version) => version + 1);
    } catch (error) {
      setBookingError(error.message || "The appointment could not be booked.");
      if (error instanceof ApiError && error.status === 409) {
        setRefreshAvailability((version) => version + 1);
      }
    } finally {
      setBookingPending(false);
    }
  }

  function selectedSlotReturnPath() {
    const params = new URLSearchParams(location.search);
    params.set("date", activeDate);
    if (selectedSlot) {
      params.set("start_at", selectedSlot.start_at);
    }
    return `${location.pathname}?${params.toString()}`;
  }

  const doctor = doctorState.doctor;

  return (
    <div className="grid gap-8">
      <Link className="w-fit font-semibold text-teal-800 hover:underline" to="/">
        Back to search
      </Link>

      {doctorState.status === "loading" && <Spinner label="Loading doctor profile..." />}
      {doctorState.status === "error" && (
        <Alert variant="error" title="Doctor not available.">{doctorState.error.message}</Alert>
      )}
      {doctorState.status === "ready" && doctor && (
        <>
          <Card>
            <PageHeader
              eyebrow="DOCTOR PROFILE"
              title={doctor.full_name}
              description={doctor.bio || "Contact the clinic for more information about this doctor's services."}
            />
            <p className="mt-4 font-semibold text-teal-800">{doctor.specialty_name}</p>
            <dl className="mt-6 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-slate-600">Consultation fee</dt>
                <dd className="mt-1 font-semibold text-slate-900">{formatFee(doctor.consultation_fee)}</dd>
              </div>
              <div>
                <dt className="text-sm text-slate-600">Appointment length</dt>
                <dd className="mt-1 font-semibold text-slate-900">
                  {doctor.appointment_duration_minutes} minutes
                </dd>
              </div>
            </dl>
          </Card>

          <section className="grid gap-5" aria-labelledby="availability-heading">
            <header className="flex flex-col gap-4">
              <div>
                <p className="text-xs font-bold tracking-[0.14em] text-teal-800">CHOOSE A TIME</p>
                <h2 className="mt-2 text-section-title font-bold tracking-tight text-slate-900" id="availability-heading">
                  Available appointments
                </h2>
                {availability.timezone && (
                  <p className="mt-2 max-w-2xl text-slate-600">
                    Times are shown in {availability.timezone}.
                  </p>
                )}
              </div>
            </header>
            <Card>
              <form className="flex flex-col gap-4 sm:flex-row sm:items-end" onSubmit={submitDate}>
                <Input
                  className="sm:max-w-xs"
                  label="Appointment date"
                  min={getLocalDateString()}
                  name="date"
                  onChange={(event) => setDateDraft(event.target.value)}
                  required
                  type="date"
                  value={dateDraft}
                />
                <Button disabled={availability.status === "loading"} type="submit">
                  {availability.status === "loading" ? "Loading times..." : "Show times"}
                </Button>
              </form>
            </Card>
            {availability.status === "loading" && <Spinner label="Loading available times..." />}
            {availability.status === "error" && (
              <Alert variant="error" title="Could not load appointment times.">
                {availability.error.message}
              </Alert>
            )}
            {availability.status === "ready" && availability.slots.length === 0 && (
              <EmptyState title="No appointment times are available on this date.">
                Try another date.
              </EmptyState>
            )}
            {availability.status === "ready" && availability.slots.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4" aria-live="polite">
                {availability.slots.map((slot) => (
                  <Button
                    aria-pressed={selectedSlot?.start_at === slot.start_at}
                    className={selectedSlot?.start_at === slot.start_at ? "ring-2 ring-teal-300 ring-offset-2" : ""}
                    key={slot.start_at}
                    onClick={() => selectSlot(slot)}
                    variant={selectedSlot?.start_at === slot.start_at ? "primary" : "secondary"}
                  >
                    {slot.start_time}
                  </Button>
                ))}
              </div>
            )}
            {selectedSlot && (
              <div className="grid gap-3">
                <Alert title="Selected time">
                  {activeDate} · {selectedSlot.start_time} ({availability.timezone}).
                  This time is not reserved until you confirm the booking.
                </Alert>
                {auth.status === "loading" && <Spinner label="Checking your account..." />}
                {auth.status === "error" && (
                  <Alert variant="error" title="Could not verify your account.">
                    {auth.error?.message || "Refresh the page and try again."}
                  </Alert>
                )}
                {auth.status === "unauthenticated" && (
                  <div className="flex flex-wrap gap-3">
                    <Link
                      className="inline-flex min-h-11 items-center justify-center rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800"
                      to={authLink("/login", selectedSlotReturnPath())}
                    >
                      Sign in to book
                    </Link>
                    <Link
                      className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-800 hover:bg-slate-50"
                      to={authLink("/register", selectedSlotReturnPath())}
                    >
                      Create patient account
                    </Link>
                  </div>
                )}
                {auth.status === "authenticated" && auth.user.role !== "patient" && (
                  <Alert>Sign in with a patient account to book this time.</Alert>
                )}
                {auth.status === "authenticated" && auth.user.role === "patient" && (
                  <Button onClick={() => {
                    setBookingError("");
                    setBookingDialogOpen(true);
                  }}>
                    Book this appointment
                  </Button>
                )}
              </div>
            )}
            {bookingConfirmation && (
              <div className="grid gap-3">
                <Alert variant="success" title="Appointment confirmed">
                  {bookingConfirmation.message} Appointment #{bookingConfirmation.appointment.id} is scheduled for{" "}
                  {formatAppointmentTime(
                    bookingConfirmation.appointment.start_at,
                    bookingConfirmation.timezone,
                  )}.
                </Alert>
                <div className="flex flex-wrap gap-3">
                  <Link
                    className="inline-flex min-h-11 items-center justify-center rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800"
                    to="/dashboard/patient"
                  >
                    View my appointments
                  </Link>
                  <a
                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-800 hover:bg-slate-50"
                    href={`/api/v1/appointments/${bookingConfirmation.appointment.id}/receipt.pdf`}
                  >
                    Download PDF receipt
                  </a>
                </div>
              </div>
            )}
          </section>
        </>
      )}
      <Modal
        actions={(
          <>
            <Button disabled={bookingPending} onClick={closeBookingDialog} variant="secondary">
              Choose another time
            </Button>
            <Button disabled={bookingPending} onClick={confirmBooking}>
              {bookingPending ? "Booking..." : "Confirm booking"}
            </Button>
          </>
        )}
        onClose={closeBookingDialog}
        open={bookingDialogOpen}
        title="Confirm appointment booking"
      >
        <p>
          Book an appointment with {doctor?.full_name} on{" "}
          {selectedSlot && formatAppointmentTime(selectedSlot.start_at, availability.timezone)}?
        </p>
        {bookingError && (
          <Alert className="mt-4" variant="error">{bookingError}</Alert>
        )}
      </Modal>
    </div>
  );
}
