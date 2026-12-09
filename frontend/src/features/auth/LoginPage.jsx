import { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { Alert, Button, Input } from "../../components/ui";
import { AuthPage } from "./AuthPage";
import { authLink, getSafeReturnPath } from "./returnUrl";

function locationPath(location) {
  const from = location.state?.from;
  if (typeof from === "string") {
    return from;
  }
  if (!from || typeof from.pathname !== "string") {
    return null;
  }
  return `${from.pathname}${from.search || ""}${from.hash || ""}`;
}

export function LoginPage() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnPath = getSafeReturnPath(searchParams.get("next"))
    || getSafeReturnPath(locationPath(location));
  const [credentials, setCredentials] = useState({ email: "", password: "" });
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage("");
    try {
      const result = await auth.login(credentials);
      const destination = returnPath || getSafeReturnPath(result.redirect_url);
      if (!destination) {
        throw new Error("Sign-in succeeded, but the server provided an unsafe redirect.");
      }
      navigate(destination, { replace: true });
    } catch (error) {
      setErrorMessage(error.message || "Sign-in failed. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function updateCredential(field, value) {
    setCredentials((current) => ({ ...current, [field]: value }));
    setErrorMessage("");
  }

  return (
    <AuthPage eyebrow="WELCOME BACK" title="Sign in to MediSlot">
      {searchParams.get("registered") === "1" && (
        <Alert className="mb-5" variant="success">
          Your patient account is ready. Sign in to continue.
        </Alert>
      )}
      {errorMessage && (
        <Alert className="mb-5" variant="error">{errorMessage}</Alert>
      )}
      <form className="grid gap-5" onSubmit={submit}>
        <Input
          autoComplete="email"
          label="Email address"
          maxLength={254}
          name="email"
          onChange={(event) => updateCredential("email", event.target.value)}
          required
          type="email"
          value={credentials.email}
        />
        <Input
          autoComplete="current-password"
          label="Password"
          maxLength={128}
          name="password"
          onChange={(event) => updateCredential("password", event.target.value)}
          required
          type="password"
          value={credentials.password}
        />
        <Link className="w-fit font-semibold text-teal-800 hover:underline" to={authLink("/forgot-password", returnPath)}>
          Forgot password?
        </Link>
        <Button className="w-full" disabled={submitting} type="submit">
          {submitting ? "Signing in..." : "Sign in"}
        </Button>
      </form>
      <p className="mt-6 text-sm text-slate-700">
        New to MediSlot?{" "}
        <Link className="font-semibold text-teal-800 hover:underline" to={authLink("/register", returnPath)}>
          Create a patient account
        </Link>
        .
      </p>
    </AuthPage>
  );
}
