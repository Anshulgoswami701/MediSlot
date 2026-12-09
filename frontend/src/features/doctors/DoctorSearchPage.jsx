import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Alert, Button, Card, EmptyState, Input, PageHeader, Select, Spinner } from "../../components/ui";
import { Pagination } from "../../components/Pagination";
import { requestJson } from "../../lib/api";
import { getLocalDateString } from "../../lib/dates";

function searchPage(search) {
  const page = Number(new URLSearchParams(search).get("page"));
  return Number.isInteger(page) && page > 0 ? page : 1;
}

function searchApiParams(search) {
  const urlParams = new URLSearchParams(search);
  const params = new URLSearchParams();
  for (const key of ["q", "specialty_id", "date"]) {
    const value = urlParams.get(key)?.trim();
    if (value) {
      params.set(key, value);
    }
  }
  params.set("page", String(searchPage(search)));
  return params;
}

function formatFee(fee) {
  if (fee === null) {
    return "Fee not listed";
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(fee));
}

function DoctorCard({ doctor }) {
  return (
    <Card as="article" className="grid gap-3">
      <p className="text-sm font-bold text-teal-800">{doctor.specialty_name}</p>
      <h3 className="text-xl font-semibold text-slate-900">{doctor.full_name}</h3>
      <p className="text-slate-600">
        {doctor.bio || "View this doctor's profile and appointment times."}
      </p>
      <p className="text-sm font-medium text-slate-700">
        {formatFee(doctor.consultation_fee)} · {doctor.appointment_duration_minutes} minute visit
      </p>
      <Link
        className="inline-flex min-h-11 w-fit items-center justify-center rounded-control bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        to={`/doctors/${doctor.id}`}
      >
        View profile and times
      </Link>
    </Card>
  );
}

export function DoctorSearchPage() {
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const requestSequence = useRef(0);
  const [query, setQuery] = useState("");
  const [specialtyId, setSpecialtyId] = useState("");
  const [date, setDate] = useState("");
  const [specialties, setSpecialties] = useState([]);
  const [specialtiesError, setSpecialtiesError] = useState("");
  const [specialtiesRetry, setSpecialtiesRetry] = useState(0);
  const [results, setResults] = useState({
    status: "loading",
    doctors: [],
    pagination: null,
    error: null,
  });

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setQuery(params.get("q") || "");
    setSpecialtyId(params.get("specialty_id") || "");
    setDate(params.get("date") || "");
  }, [location.search]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setSpecialtiesError("");

    requestJson("/api/v1/specialties", { signal: controller.signal })
      .then((response) => {
        if (!Array.isArray(response.specialties)) {
          throw new Error("The specialties response was invalid.");
        }
        if (active) {
          setSpecialties(response.specialties);
        }
      })
      .catch((error) => {
        if (active && error.name !== "AbortError") {
          setSpecialtiesError(error.message);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [specialtiesRetry]);

  useEffect(() => {
    const sequence = ++requestSequence.current;
    const controller = new AbortController();
    const params = searchApiParams(location.search);
    setResults({ status: "loading", doctors: [], pagination: null, error: null });

    requestJson(`/api/v1/doctors?${params.toString()}`, { signal: controller.signal })
      .then((response) => {
        if (!Array.isArray(response.doctors) || !response.pagination) {
          throw new Error("The doctor search response was invalid.");
        }
        if (sequence === requestSequence.current) {
          setResults({
            status: "ready",
            doctors: response.doctors,
            pagination: response.pagination,
            error: null,
          });
        }
      })
      .catch((error) => {
        if (sequence === requestSequence.current && error.name !== "AbortError") {
          setResults({ status: "error", doctors: [], pagination: null, error });
        }
      });

    return () => {
      controller.abort();
      if (sequence === requestSequence.current) {
        requestSequence.current += 1;
      }
    };
  }, [location.search]);

  function submitSearch(event) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (specialtyId) params.set("specialty_id", specialtyId);
    if (date) params.set("date", date);
    params.set("page", "1");
    setSearchParams(params, { replace: true });
  }

  function changePage(page) {
    const params = searchApiParams(location.search);
    params.set("page", String(page));
    setSearchParams(params, { replace: true });
  }

  return (
    <div className="grid gap-10">
      <PageHeader
        eyebrow="CARE THAT FITS YOUR DAY"
        title="Find the right doctor for you."
        description="Search trusted clinic doctors and explore appointment times that work for your schedule."
      />

      <Card>
        <h2 className="text-xl font-semibold text-slate-900">Find a doctor</h2>
        <form className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4 lg:items-end" onSubmit={submitSearch}>
          <Input
            label="Doctor or specialty"
            maxLength={100}
            name="q"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="e.g. Dr. Asha or cardiology"
            type="search"
            value={query}
          />
          <Select
            label="Specialty"
            name="specialty_id"
            onChange={(event) => setSpecialtyId(event.target.value)}
            value={specialtyId}
          >
            <option value="">All specialties</option>
            {specialties.map((specialty) => (
              <option key={specialty.id} value={specialty.id}>{specialty.name}</option>
            ))}
          </Select>
          <Input
            label={<>Appointment date <span className="font-normal text-slate-500">(optional)</span></>}
            min={getLocalDateString()}
            name="date"
            onChange={(event) => setDate(event.target.value)}
            type="date"
            value={date}
          />
          <Button className="w-full" type="submit">Search doctors</Button>
        </form>
        {specialtiesError && (
          <Alert className="mt-4" variant="error" title="Specialty filters could not be loaded.">
            <p>{specialtiesError}</p>
            <Button className="mt-3" variant="secondary" onClick={() => setSpecialtiesRetry((retry) => retry + 1)}>
              Retry specialties
            </Button>
          </Alert>
        )}
      </Card>

      <section className="grid gap-5" aria-labelledby="doctor-results-title">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-bold tracking-[0.14em] text-teal-800">YOUR CARE OPTIONS</p>
            <h2 className="mt-2 text-section-title font-bold text-slate-900" id="doctor-results-title">
              Available doctors
            </h2>
          </div>
          {results.status === "ready" && (
            <p className="text-sm text-slate-600" aria-live="polite">
              {results.pagination.total} doctor{results.pagination.total === 1 ? "" : "s"} found
            </p>
          )}
        </div>
        {results.status === "loading" && <Spinner label="Searching doctors..." />}
        {results.status === "error" && (
          <Alert variant="error" title="Could not load doctors.">{results.error.message}</Alert>
        )}
        {results.status === "ready" && results.doctors.length === 0 && (
          <EmptyState title="No doctors match these filters.">
            Try another search.
          </EmptyState>
        )}
        {results.status === "ready" && results.doctors.length > 0 && (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              {results.doctors.map((doctor) => <DoctorCard doctor={doctor} key={doctor.id} />)}
            </div>
            <Pagination
              currentPage={results.pagination.page}
              disabled={results.status === "loading"}
              label="Doctor search pages"
              onPageChange={changePage}
              totalPages={results.pagination.pages}
            />
          </>
        )}
      </section>
    </div>
  );
}
