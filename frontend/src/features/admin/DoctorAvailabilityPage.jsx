import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Alert, Button, Card, EmptyState, Input, Spinner } from "../../components/ui";
import { requestJson } from "../../lib/api";
import { isValidIsoDate } from "../../lib/dates";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function createWeek() {
  return weekdays.map((name, weekday) => ({
    name,
    weekday,
    enabled: false,
    start_time: "09:00",
    end_time: "17:00",
    break_start: "",
    break_end: "",
  }));
}

function mapSchedule(weeklyHours) {
  const week = createWeek();
  weeklyHours.forEach((window) => {
    if (Number.isInteger(window.weekday) && window.weekday >= 0 && window.weekday <= 6) {
      week[window.weekday] = {
        ...week[window.weekday],
        enabled: Boolean(window.is_available),
        start_time: window.start_time || "09:00",
        end_time: window.end_time || "17:00",
        break_start: window.break_start || "",
        break_end: window.break_end || "",
      };
    }
  });
  return week;
}

function validateSchedule(week, unavailableDates) {
  for (const day of week.filter((item) => item.enabled)) {
    if (!day.start_time || !day.end_time || day.start_time >= day.end_time) {
      return `${day.name}: enter a start and end time, with the start before the end.`;
    }
    if (Boolean(day.break_start) !== Boolean(day.break_end)) {
      return `${day.name}: provide both break times or leave both empty.`;
    }
    if (
      day.break_start
      && !(day.start_time <= day.break_start
        && day.break_start < day.break_end
        && day.break_end <= day.end_time)
    ) {
      return `${day.name}: break times must fall inside the working hours.`;
    }
  }
  if (unavailableDates.length > 366) {
    return "A schedule can include at most 366 unavailable dates.";
  }
  const seen = new Set();
  for (const item of unavailableDates) {
    if (!isValidIsoDate(item.date)) {
      return "Every unavailable date must be a valid calendar date.";
    }
    if (seen.has(item.date)) {
      return `${item.date} is listed more than once.`;
    }
    if (item.reason && item.reason.length > 255) {
      return "Unavailable date reasons must be 255 characters or fewer.";
    }
    seen.add(item.date);
  }
  return "";
}

export function DoctorAvailabilityPage() {
  const { doctorId } = useParams();
  const requestSequence = useRef(0);
  const [scheduleState, setScheduleState] = useState({
    status: "loading",
    weeklyHours: createWeek(),
    unavailableDates: [],
    error: null,
  });
  const [newDate, setNewDate] = useState("");
  const [newReason, setNewReason] = useState("");
  const [formError, setFormError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const loadSchedule = useCallback(async (signal) => {
    const sequence = ++requestSequence.current;
    if (!/^[1-9]\d*$/.test(doctorId || "")) {
      if (sequence === requestSequence.current) {
        setScheduleState({
          status: "error",
          weeklyHours: createWeek(),
          unavailableDates: [],
          error: new Error("Doctor not found."),
        });
      }
      return;
    }
    setScheduleState((current) => ({ ...current, status: "loading", error: null }));
    try {
      const result = await requestJson(`/api/v1/admin/doctors/${doctorId}/availability`, { signal });
      if (!Array.isArray(result.weekly_hours) || !Array.isArray(result.unavailable_dates)) {
        throw new Error("The doctor availability response was invalid.");
      }
      if (sequence === requestSequence.current) {
        setScheduleState({
          status: "ready",
          weeklyHours: mapSchedule(result.weekly_hours),
          unavailableDates: result.unavailable_dates,
          error: null,
        });
      }
    } catch (error) {
      if (sequence === requestSequence.current && error.name !== "AbortError") {
        setScheduleState((current) => ({ ...current, status: "error", error }));
      }
    }
  }, [doctorId]);

  useEffect(() => {
    const controller = new AbortController();
    loadSchedule(controller.signal);
    return () => {
      controller.abort();
      requestSequence.current += 1;
    };
  }, [loadSchedule, refreshVersion]);

  function updateWeekday(weekday, key, value) {
    setScheduleState((current) => ({
      ...current,
      weeklyHours: current.weeklyHours.map((day) => (
        day.weekday === weekday ? { ...day, [key]: value } : day
      )),
    }));
    setSaveError("");
  }

  function addUnavailableDate(event) {
    event.preventDefault();
    setFormError("");
    if (!isValidIsoDate(newDate)) {
      setFormError("Choose a valid unavailable date.");
      return;
    }
    if (scheduleState.unavailableDates.some((item) => item.date === newDate)) {
      setFormError("That unavailable date is already listed.");
      return;
    }
    if (newReason.length > 255) {
      setFormError("The reason must be 255 characters or fewer.");
      return;
    }
    setScheduleState((current) => ({
      ...current,
      unavailableDates: [...current.unavailableDates, { date: newDate, reason: newReason.trim() || null }]
        .sort((left, right) => left.date.localeCompare(right.date)),
    }));
    setNewDate("");
    setNewReason("");
    setSaveError("");
  }

  function removeUnavailableDate(date) {
    setScheduleState((current) => ({
      ...current,
      unavailableDates: current.unavailableDates.filter((item) => item.date !== date),
    }));
    setSaveError("");
  }

  async function saveSchedule() {
    setNotice("");
    setSaveError("");
    const validationError = validateSchedule(
      scheduleState.weeklyHours,
      scheduleState.unavailableDates,
    );
    if (validationError) {
      setSaveError(validationError);
      return;
    }
    setSaving(true);
    const weeklyHours = scheduleState.weeklyHours
      .filter((day) => day.enabled)
      .map((day) => ({
        weekday: day.weekday,
        start_time: day.start_time,
        end_time: day.end_time,
        break_start: day.break_start || null,
        break_end: day.break_end || null,
      }));
    try {
      const result = await requestJson(`/api/v1/admin/doctors/${doctorId}/availability`, {
        method: "PUT",
        body: {
          weekly_hours: weeklyHours,
          unavailable_dates: scheduleState.unavailableDates,
        },
      });
      if (
        !Number.isInteger(result.weekly_hours)
        || !Number.isInteger(result.unavailable_dates)
      ) {
        throw new Error("The schedule save response was invalid.");
      }
      setNotice(
        `Schedule saved: ${result.weekly_hours} working windows and ${result.unavailable_dates} unavailable dates.`,
      );
      setRefreshVersion((version) => version + 1);
    } catch (error) {
      setSaveError(error.message || "The schedule could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6">
      <header>
        <p className="text-xs font-bold tracking-[0.14em] text-teal-800">ADMINISTRATION</p>
        <h2 className="mt-2 text-section-title font-bold text-slate-900">Doctor availability</h2>
        <p className="mt-2 text-slate-600">
          Set weekly working times and unavailable dates for doctor #{doctorId}. Times use the clinic timezone.
        </p>
      </header>
      <Link className="w-fit font-semibold text-teal-800 hover:underline" to="/dashboard/admin/doctors">
        Back to doctor management
      </Link>

      {notice && <Alert variant="success">{notice}</Alert>}
      {scheduleState.status === "loading" && <Spinner label="Loading doctor availability..." />}
      {scheduleState.status === "error" && (
        <div className="grid gap-3">
          <Alert variant="error" title="Could not load doctor availability.">
            {scheduleState.error.message}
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
      {scheduleState.status === "ready" && (
        <>
          <section className="grid gap-4" aria-labelledby="weekly-hours-heading">
            <header>
              <h3 className="text-xl font-semibold text-slate-900" id="weekly-hours-heading">
                Weekly working hours
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Set one working window and an optional break for each weekday.
              </p>
            </header>
            <div className="grid gap-3">
              {scheduleState.weeklyHours.map((day) => (
                <Card as="fieldset" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" key={day.weekday}>
                  <legend className="px-2 font-semibold text-slate-900">{day.name}</legend>
                  <label className="flex min-h-11 items-center gap-2 font-semibold text-slate-800">
                    <input
                      checked={day.enabled}
                      disabled={saving}
                      onChange={(event) => updateWeekday(day.weekday, "enabled", event.target.checked)}
                      type="checkbox"
                    />
                    Open
                  </label>
                  <Input
                    disabled={saving || !day.enabled}
                    label="Opens"
                    onChange={(event) => updateWeekday(day.weekday, "start_time", event.target.value)}
                    required={day.enabled}
                    type="time"
                    value={day.start_time}
                  />
                  <Input
                    disabled={saving || !day.enabled}
                    label="Closes"
                    onChange={(event) => updateWeekday(day.weekday, "end_time", event.target.value)}
                    required={day.enabled}
                    type="time"
                    value={day.end_time}
                  />
                  <Input
                    disabled={saving || !day.enabled}
                    label="Break starts"
                    onChange={(event) => updateWeekday(day.weekday, "break_start", event.target.value)}
                    type="time"
                    value={day.break_start}
                  />
                  <Input
                    disabled={saving || !day.enabled}
                    label="Break ends"
                    onChange={(event) => updateWeekday(day.weekday, "break_end", event.target.value)}
                    type="time"
                    value={day.break_end}
                  />
                </Card>
              ))}
            </div>
          </section>

          <section className="grid gap-4" aria-labelledby="unavailable-dates-heading">
            <header>
              <h3 className="text-xl font-semibold text-slate-900" id="unavailable-dates-heading">
                Unavailable dates
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Saving a date that conflicts with upcoming bookings will be rejected.
              </p>
            </header>
            <Card as="div">
              <form className="grid gap-3 sm:grid-cols-3 sm:items-end" onSubmit={addUnavailableDate}>
                <Input
                  label="Date"
                  onChange={(event) => setNewDate(event.target.value)}
                  required
                  type="date"
                  value={newDate}
                />
                <Input
                  label={<>Reason <span className="font-normal text-slate-500">(optional)</span></>}
                  maxLength={255}
                  onChange={(event) => setNewReason(event.target.value)}
                  value={newReason}
                />
                <Button disabled={saving} type="submit" variant="secondary">Add date</Button>
              </form>
              {formError && <Alert className="mt-4" variant="error">{formError}</Alert>}
              {scheduleState.unavailableDates.length === 0 ? (
                <EmptyState title="No unavailable dates added." />
              ) : (
                <ul className="mt-4 grid gap-2">
                  {scheduleState.unavailableDates.map((item) => (
                    <li
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
                      key={item.date}
                    >
                      <span className="text-slate-800">
                        {item.date}{item.reason ? ` · ${item.reason}` : ""}
                      </span>
                      <Button
                        disabled={saving}
                        onClick={() => removeUnavailableDate(item.date)}
                        variant="secondary"
                      >
                        Remove {item.date}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>

          {saveError && <Alert variant="error">{saveError}</Alert>}
          <Button className="w-fit" disabled={saving} onClick={saveSchedule}>
            {saving ? "Saving schedule..." : "Save schedule"}
          </Button>
        </>
      )}
    </div>
  );
}
