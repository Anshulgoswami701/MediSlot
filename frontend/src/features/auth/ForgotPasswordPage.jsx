import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Alert, Button, Input } from "../../components/ui";
import { requestJson } from "../../lib/api";
import { AuthPage } from "./AuthPage";
import { authLink, getSafeReturnPath } from "./returnUrl";

export function ForgotPasswordPage() {
  const [searchParams] = useSearchParams();
  const returnPath = getSafeReturnPath(searchParams.get("next"));
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setMessage("");
    setErrorMessage("");
    try {
      const result = await requestJson("/api/v1/auth/password-reset", {
        method: "POST",
        body: { email },
      });
      if (typeof result?.message !== "string") {
        throw new Error("The password-reset response was invalid.");
      }
      setMessage(result.message);
    } catch (error) {
      setErrorMessage(error.message || "The reset request could not be completed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthPage
      description="Enter your account email and we’ll send a password reset link if it matches an active account."
      eyebrow="ACCOUNT RECOVERY"
      title="Forgot your password?"
    >
      {message && (
        <Alert className="mb-5" variant="success">{message}</Alert>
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
          onChange={(event) => {
            setEmail(event.target.value);
            setMessage("");
            setErrorMessage("");
          }}
          required
          type="email"
          value={email}
        />
        <Button className="w-full" disabled={submitting} type="submit">
          {submitting ? "Sending..." : "Send reset link"}
        </Button>
      </form>
      <p className="mt-6 text-sm">
        <Link className="font-semibold text-teal-800 hover:underline" to={authLink("/login", returnPath)}>
          Back to sign in
        </Link>
      </p>
    </AuthPage>
  );
}
