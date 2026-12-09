import { useCallback, useEffect, useState } from "react";
import { Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import { NotFound } from "./app/NotFound";
import { Alert, Button, Card, PageHeader, Spinner } from "./components/ui";
import { PublicLayout } from "./components/PublicLayout";
import { requestJson } from "./lib/api";

function HomePage() {
  const auth = useAuth();
  const [health, setHealth] = useState({ status: "loading", error: null, value: null });

  const loadHealth = useCallback(async (signal) => {
    setHealth({ status: "loading", error: null, value: null });
    try {
      const value = await requestJson("/api/v1/health", { signal });
      setHealth({ status: "ready", error: null, value });
    } catch (error) {
      if (error.name !== "AbortError") {
        setHealth({ status: "error", error, value: null });
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadHealth(controller.signal);
    return () => controller.abort();
  }, [loadHealth]);

  return (
    <div className="grid gap-8">
      <PageHeader
        eyebrow="MIGRATION WORKSPACE"
        title="React foundation is ready"
        description="Flask remains the API and session backend. This development shell verifies that same-origin API requests are working before migrating screens."
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="text-lg font-semibold">Flask API</h2>
          <div className="mt-4" aria-live="polite">
            {health.status === "loading" && <Spinner label="Checking the Flask API..." />}
            {health.status === "ready" && (
              <Alert variant="success">API status: {health.value.status}</Alert>
            )}
            {health.status === "error" && (
              <Alert className="mt-2" variant="error">{health.error.message}</Alert>
            )}
          </div>
          <Button
            className="mt-4"
            disabled={health.status === "loading"}
            onClick={() => loadHealth()}
            variant="secondary"
          >
            Retry API check
          </Button>
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Session</h2>
          <div className="mt-4" aria-live="polite">
            {auth.status === "loading" && <Spinner label="Checking your session..." />}
            {auth.status === "authenticated" && (
              <Alert variant="success">Signed in as {auth.user.full_name} ({auth.user.role}).</Alert>
            )}
            {auth.status === "unauthenticated" && <Alert>You are not signed in.</Alert>}
            {auth.status === "error" && (
              <Alert variant="error">{auth.error.message || "Could not verify your session."}</Alert>
            )}
          </div>
          <Button
            className="mt-4"
            disabled={auth.status === "loading"}
            onClick={auth.refreshAuth}
            variant="secondary"
          >
            Refresh session
          </Button>
        </Card>
      </div>
    </div>
  );
}

function RouteNotFound() {
  return (
    <PublicLayout>
      <NotFound />
    </PublicLayout>
  );
}

function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={(
          <PublicLayout>
            <HomePage />
          </PublicLayout>
        )}
      />
      <Route path="*" element={<RouteNotFound />} />
    </Routes>
  );
}

export default App;
