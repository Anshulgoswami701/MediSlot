import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Card, EmptyState, Input, Spinner } from "../../components/ui";
import { requestJson } from "../../lib/api";
import { isValidIsoDate } from "../../lib/dates";

const reportStatuses = [
  ["total", "Total"],
  ["booked", "Booked"],
  ["completed", "Completed"],
  ["cancelled", "Cancelled"],
  ["no_show", "No-show"],
];

function validReport(result) {
  return result?.totals
    && reportStatuses.every(([key]) => Number.isInteger(result.totals[key]))
    && Array.isArray(result.by_doctor)
    && Array.isArray(result.by_date)
    && isValidIsoDate(result.from_date)
    && isValidIsoDate(result.to_date)
    && typeof result.timezone === "string";
}

export function AdminDashboardPage() {
  const requestSequence = useRef(0);
  const [range, setRange] = useState({ from: "", to: "" });
  const [appliedRange, setAppliedRange] = useState(null);
  const [rangeError, setRangeError] = useState("");
  const [reportState, setReportState] = useState({ status: "loading", report: null, error: null });
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    const sequence = ++requestSequence.current;
    const controller = new AbortController();
    setReportState({ status: "loading", report: null, error: null });
    const params = new URLSearchParams();
    if (appliedRange) {
      params.set("from", appliedRange.from);
      params.set("to", appliedRange.to);
    }
    const query = params.toString();
    const suffix = query ? `?${query}` : "";

    requestJson(`/api/v1/admin/reports/appointments${suffix}`, { signal: controller.signal })
      .then((report) => {
        if (!validReport(report)) {
          throw new Error("The appointment report response was invalid.");
        }
        if (sequence !== requestSequence.current) {
          return;
        }
        setReportState({ status: "ready", report, error: null });
        setRange((current) => (
          current.from || current.to
            ? current
            : { from: report.from_date, to: report.to_date }
        ));
      })
      .catch((error) => {
        if (sequence === requestSequence.current && error.name !== "AbortError") {
          setReportState({ status: "error", report: null, error });
        }
      });

    return () => {
      controller.abort();
      if (sequence === requestSequence.current) {
        requestSequence.current += 1;
      }
    };
  }, [appliedRange, refreshVersion]);

  function updateRange(key, value) {
    setRange((current) => ({ ...current, [key]: value }));
    setRangeError("");
  }

  function submitRange(event) {
    event.preventDefault();
    if (!isValidIsoDate(range.from) || !isValidIsoDate(range.to)) {
      setRangeError("Choose a valid start and end date.");
      return;
    }
    if (range.from > range.to) {
      setRangeError("The start date must not be after the end date.");
      return;
    }
    setRangeError("");
    setAppliedRange({ from: range.from, to: range.to });
  }

  return (
    <div className="grid gap-6">
      <header>
        <p className="text-xs font-bold tracking-[0.14em] text-teal-800">ADMINISTRATION</p>
        <h2 className="mt-2 text-section-title font-bold text-slate-900">Appointment report</h2>
        <p className="mt-2 text-slate-600">Review clinic activity and appointment outcomes.</p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2" aria-label="Admin quick actions">
        <Card as="article">
          <h3 className="text-lg font-semibold">Doctor management</h3>
          <p className="mt-2 text-slate-600">Create accounts, update profiles, and manage availability.</p>
          <Link className="mt-4 inline-block font-semibold text-teal-800 hover:underline" to="/dashboard/admin/doctors">
            Manage doctors
          </Link>
        </Card>
        <Card as="article">
          <h3 className="text-lg font-semibold">Appointment management</h3>
          <p className="mt-2 text-slate-600">Search, filter, and review clinic appointments.</p>
          <Link className="mt-4 inline-block font-semibold text-teal-800 hover:underline" to="/dashboard/admin/appointments">
            Manage appointments
          </Link>
        </Card>
      </section>

      <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={submitRange}>
        <Input
          label="From"
          onChange={(event) => updateRange("from", event.target.value)}
          required
          type="date"
          value={range.from}
        />
        <Input
          label="To"
          onChange={(event) => updateRange("to", event.target.value)}
          required
          type="date"
          value={range.to}
        />
        <Button type="submit">Apply date range</Button>
      </form>
      {rangeError && <Alert variant="error">{rangeError}</Alert>}

      {reportState.status === "loading" && <Spinner label="Loading appointment report..." />}
      {reportState.status === "error" && (
        <div className="grid gap-3">
          <Alert variant="error" title="Could not load the appointment report.">
            {reportState.error.message}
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
      {reportState.status === "ready" && (
        <>
          <p className="text-sm text-slate-600">
            Reporting {reportState.report.from_date} through {reportState.report.to_date}
            {" "}({reportState.report.timezone}).
          </p>
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="Appointment totals">
            {reportStatuses.map(([key, label]) => (
              <Card as="article" className="grid gap-2" key={key}>
                <p className="text-sm font-semibold text-slate-600">{label}</p>
                <p className="text-3xl font-bold text-slate-900">{reportState.report.totals[key]}</p>
              </Card>
            ))}
          </section>
          <section className="grid gap-3" aria-labelledby="admin-doctor-report-heading">
            <h3 className="text-xl font-semibold text-slate-900" id="admin-doctor-report-heading">
              Appointments by doctor
            </h3>
            {reportState.report.by_doctor.length === 0 ? (
              <EmptyState title="No appointment activity in this period." />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-700">
                    <tr>
                      <th className="px-4 py-3" scope="col">Doctor</th>
                      {reportStatuses.map(([key, label]) => (
                        <th className="px-4 py-3" key={key} scope="col">{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {reportState.report.by_doctor.map((item) => (
                      <tr key={item.doctor_id}>
                        <th className="px-4 py-3 font-semibold" scope="row">{item.doctor_name}</th>
                        {reportStatuses.map(([key]) => (
                          <td className="px-4 py-3" key={key}>{item[key]}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="grid gap-3" aria-labelledby="admin-daily-report-heading">
            <h3 className="text-xl font-semibold text-slate-900" id="admin-daily-report-heading">
              Daily activity
            </h3>
            {reportState.report.by_date.length === 0 ? (
              <EmptyState title="No daily activity to show." />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-700">
                    <tr>
                      <th className="px-4 py-3" scope="col">Date</th>
                      {reportStatuses.map(([key, label]) => (
                        <th className="px-4 py-3" key={key} scope="col">{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {reportState.report.by_date.map((item) => (
                      <tr key={item.date}>
                        <th className="px-4 py-3 font-semibold" scope="row">{item.date}</th>
                        {reportStatuses.map(([key]) => (
                          <td className="px-4 py-3" key={key}>{item[key]}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
