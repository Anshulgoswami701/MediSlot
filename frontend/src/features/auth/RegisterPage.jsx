import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Button, Input } from "../../components/ui";
import { PasswordInput } from "../../components/PasswordInput";
import { requestJson } from "../../lib/api";
import { AuthPage } from "./AuthPage";
import { authLink, getSafeReturnPath } from "./returnUrl";

const initialForm = {
  full_name: "",
  email: "",
  phone: "",
  password: "",
};

function fieldErrorsFrom(error) {
  return Object.fromEntries(
    Object.entries(error.fields || {}).filter(([, message]) => typeof message === "string"),
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnPath = getSafeReturnPath(searchParams.get("next"));
  const [form, setForm] = useState(initialForm);
  const [fieldErrors, setFieldErrors] = useState({});
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setErrorMessage("");
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage("");
    setFieldErrors({});
    try {
      await requestJson("/api/v1/auth/register", {
        method: "POST",
        body: form,
      });
      const params = new URLSearchParams({ registered: "1" });
      if (returnPath) {
        params.set("next", returnPath);
      }
      navigate(`/login?${params.toString()}`, { replace: true });
    } catch (error) {
      setErrorMessage(error.message || "Account creation failed. Try again.");
      setFieldErrors(fieldErrorsFrom(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthPage
      description="Patient registration is open. Doctor and admin accounts are provisioned separately."
      eyebrow="GET STARTED"
      title="Create your account"
    >
      {errorMessage && (
        <Alert className="mb-5" variant="error">{errorMessage}</Alert>
      )}
      <form className="grid gap-5" onSubmit={submit}>
        <Input
          autoComplete="name"
          error={fieldErrors.full_name}
          label="Full name"
          maxLength={120}
          minLength={1}
          name="full_name"
          onChange={(event) => updateField("full_name", event.target.value)}
          required
          type="text"
          value={form.full_name}
        />
        <Input
          autoComplete="email"
          error={fieldErrors.email}
          label="Email address"
          maxLength={254}
          name="email"
          onChange={(event) => updateField("email", event.target.value)}
          required
          type="email"
          value={form.email}
        />
        <Input
          autoComplete="tel"
          error={fieldErrors.phone}
          label={<>Phone <span className="font-normal text-slate-500">(optional)</span></>}
          maxLength={32}
          name="phone"
          onChange={(event) => updateField("phone", event.target.value)}
          type="tel"
          value={form.phone}
        />
        <PasswordInput
          allowSuggestion
          error={fieldErrors.password}
          hint="Use 12-128 characters with uppercase, lowercase, and a number. Special characters are optional."
          label="Password"
          maxLength={128}
          onChange={(event) => updateField("password", event.target.value)}
          onValueChange={(value) => updateField("password", value)}
          required
          value={form.password}
        />
        <Button className="w-full" disabled={submitting} type="submit">
          {submitting ? "Creating account..." : "Create patient account"}
        </Button>
      </form>
      <p className="mt-6 text-sm text-slate-700">
        Already registered?{" "}
        <Link className="font-semibold text-teal-800 hover:underline" to={authLink("/login", returnPath)}>
          Sign in
        </Link>
        .
      </p>
    </AuthPage>
  );
}
