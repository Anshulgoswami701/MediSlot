import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Alert, Button, Spinner } from "../components/ui";

export function ProtectedRoute({ children, roles }) {
  const auth = useAuth();
  const location = useLocation();

  if (auth.status === "loading") {
    return <Spinner label="Checking your session..." />;
  }

  if (auth.status === "error") {
    return (
      <Alert variant="error" title="Could not verify your session.">
        <p>{auth.error?.message || "Try again."}</p>
        <Button className="mt-3" variant="secondary" onClick={auth.refreshAuth}>
          Retry
        </Button>
      </Alert>
    );
  }

  if (auth.status !== "authenticated") {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (roles?.length && !roles.includes(auth.user.role)) {
    return (
      <Alert variant="error" title="Access denied">
        Your account does not have permission to view this page.
      </Alert>
    );
  }

  return children;
}
