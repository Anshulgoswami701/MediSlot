import { useEffect, useState } from "react";

function App() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    fetch("/api/v1/health", {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Health check failed (${response.status})`);
        }
        return response.json();
      })
      .then(setHealth)
      .catch((requestError) => {
        if (requestError.name !== "AbortError") {
          setError(requestError.message);
        }
      });

    return () => controller.abort();
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 px-6 py-16 text-slate-900">
      <section className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold tracking-wide text-teal-700">MEDISLOT</p>
        <h1 className="mt-3 text-4xl font-bold">React migration foundation</h1>
        <p className="mt-4 text-slate-600">
          Vite, React, React Router dependencies, and Tailwind CSS are configured.
        </p>
        <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4" aria-live="polite">
          {error ? (
            <p className="font-medium text-red-700">{error}</p>
          ) : health ? (
            <p className="font-medium text-teal-700">Flask API: {health.status}</p>
          ) : (
            <p className="text-slate-500">Checking Flask API...</p>
          )}
        </div>
      </section>
    </main>
  );
}

export default App;
