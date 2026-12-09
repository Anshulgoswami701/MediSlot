import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { PasswordInput } from "../../components/PasswordInput";
import { Alert, Button, Spinner } from "../../components/ui";
import { ApiError, requestJson } from "../../lib/api";
import { AuthPage } from "./AuthPage";

export function ResetPasswordPage() {
  const { token } = useParams();
  const { refreshAuth } = useAuth();
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [tokenStatus, setTokenStatus] = useState("checking");
  const [validationError, setValidationError] = useState("");
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setTokenStatus("checking");
    setValidationError("");
    requestJson(
      `/api/v1/auth/password-reset/validate?token=${encodeURIComponent(token || "")}`,
      { signal: controller.signal },
    )
      .then((result) => {
        if (typeof result?.valid !== "boolean") {
          throw new Error("The reset-link validation response was invalid.");
        }
        setTokenStatus(result.valid ? "valid" : "invalid");
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setValidationError(error.message || "The reset link could not be checked.");
          setTokenStatus("error");
        }
      });

    return () => controller.abort();
  }, [token, validationAttempt]);

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage("");
    setPasswordError("");
    try {
      const result = await requestJson("/api/v1/auth/password-reset/confirm", {
        method: "POST",
        body: { token, password },
      });
      if (typeof result?.message !== "string") {
        throw new Error("The password-reset response was invalid.");
      }
      setSuccessMessage(result.message);
      setPassword("");
      await refreshAuth();
    } catch (error) {
      if (error instanceof ApiError && error.code === "invalid_reset_link") {
        setTokenStatus("invalid");
        setErrorMessage(error.message);
      } else {
        setErrorMessage(error.message || "The password could not be updated.");
        if (typeof error.fields?.password === "string") {
          setPasswordError(error.fields.password);
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthPage eyebrow="ACCOUNT RECOVERY" title="Choose a new password">
      {successMessage && (
        <div className="grid gap-5">
          <Alert variant="success">{successMessage}</Alert>
          <Link className="font-semibold text-teal-800 hover:underline" to="/login">
            Sign in with your new password
          </Link>
        </div>
      )}
      {!successMessage && tokenStatus === "checking" && (
        <Spinner label="Checking your reset link..." />
      )}
      {!successMessage && tokenStatus === "invalid" && (
        <div className="grid gap-5">
          <Alert variant="error">
            {errorMessage || "This reset link is invalid or expired. Request a new one."}
          </Alert>
          <Link className="font-semibold text-teal-800 hover:underline" to="/forgot-password">
            Request another reset link
          </Link>
        </div>
      )}
      {!successMessage && tokenStatus === "error" && (
        <div className="grid gap-5">
          <Alert variant="error">{validationError}</Alert>
          <Button
            className="w-full"
            onClick={() => setValidationAttempt((attempt) => attempt + 1)}
            variant="secondary"
          >
            Retry link check
          </Button>
        </div>
      )}
      {!successMessage && tokenStatus === "valid" && (
        <>
          <p className="mb-5 text-slate-600">Choose a strong password for your MediSlot account.</p>
          {errorMessage && (
            <Alert className="mb-5" variant="error">{errorMessage}</Alert>
          )}
          <form className="grid gap-5" onSubmit={submit}>
            <PasswordInput
              error={passwordError}
              hint="Use 12-128 characters with uppercase, lowercase, and a number."
              label="New password"
              maxLength={128}
              onChange={(event) => {
                setPassword(event.target.value);
                setPasswordError("");
                setErrorMessage("");
              }}
              required
              value={password}
            />
            <Button className="w-full" disabled={submitting} type="submit">
              {submitting ? "Updating password..." : "Update password"}
            </Button>
          </form>
        </>
      )}
      <p className="mt-6 text-sm">
        <Link className="font-semibold text-teal-800 hover:underline" to="/login">
          Back to sign in
        </Link>
      </p>
    </AuthPage>
  );
}
