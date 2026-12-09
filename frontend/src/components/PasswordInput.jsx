import { useEffect, useId, useRef, useState } from "react";
import { Button } from "./ui";

function secureRandomIndex(length) {
  if (!window.crypto || typeof window.crypto.getRandomValues !== "function") {
    throw new Error("Secure password suggestions are not supported by this browser.");
  }

  const range = 0x100000000;
  const limit = Math.floor(range / length) * length;
  const value = new Uint32Array(1);
  do {
    window.crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return value[0] % length;
}

function createSuggestedPassword() {
  const uppercase = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const lowercase = "abcdefghijklmnopqrstuvwxyz";
  const digits = "0123456789";
  const alphabet = uppercase + lowercase + digits;
  const password = [
    uppercase[secureRandomIndex(uppercase.length)],
    lowercase[secureRandomIndex(lowercase.length)],
    digits[secureRandomIndex(digits.length)],
  ];

  while (password.length < 16) {
    password.push(alphabet[secureRandomIndex(alphabet.length)]);
  }

  for (let index = password.length - 1; index > 0; index -= 1) {
    const swapIndex = secureRandomIndex(index + 1);
    [password[index], password[swapIndex]] = [password[swapIndex], password[index]];
  }

  return password.join("");
}

export function PasswordInput({
  label = "Password",
  id,
  name = "password",
  value,
  defaultValue = "",
  onChange,
  onValueChange,
  hint,
  error,
  required = false,
  maxLength = 128,
  autoComplete = "new-password",
  allowSuggestion = false,
  className = "",
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const inputRef = useRef(null);
  const selectSuggestion = useRef(false);
  const [internalValue, setInternalValue] = useState(defaultValue);
  const [visible, setVisible] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeIsError, setNoticeIsError] = useState(false);
  const controlled = value !== undefined;
  const currentValue = controlled ? value : internalValue;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const statusId = allowSuggestion ? `${inputId}-status` : undefined;

  useEffect(() => {
    if (selectSuggestion.current) {
      inputRef.current?.focus();
      inputRef.current?.select();
      selectSuggestion.current = false;
    }
  }, [currentValue]);

  function updateValue(nextValue) {
    if (!controlled) {
      setInternalValue(nextValue);
    }
    onValueChange?.(nextValue);
  }

  function handleChange(event) {
    if (!controlled) {
      setInternalValue(event.target.value);
    }
    onChange?.(event);
    setNotice("");
    setNoticeIsError(false);
  }

  function suggestPassword() {
    try {
      updateValue(createSuggestedPassword());
      setVisible(true);
      setNotice("Suggested password shown. Copy or save it before continuing.");
      setNoticeIsError(false);
      selectSuggestion.current = true;
    } catch (suggestionError) {
      setNotice(suggestionError.message);
      setNoticeIsError(true);
    }
  }

  return (
    <div className="grid gap-1.5">
      <label className="font-semibold text-slate-800" htmlFor={inputId}>{label}</label>
      <input
        ref={inputRef}
        id={inputId}
        name={name}
        type={visible ? "text" : "password"}
        value={currentValue}
        onChange={handleChange}
        required={required}
        minLength={12}
        maxLength={maxLength}
        autoComplete={autoComplete}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={[hintId, errorId, statusId].filter(Boolean).join(" ") || undefined}
        className={`min-h-11 w-full rounded-control border border-control-border bg-surface px-3 py-2 text-ink focus-visible:border-brand-700 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-600 ${error ? "border-red-700" : ""} ${className}`}
      />
      {hint && <p className="text-sm text-slate-600" id={hintId}>{hint}</p>}
      {error && <p className="text-sm font-medium text-red-700" id={errorId}>{error}</p>}
      <div className="flex flex-wrap gap-2">
        {allowSuggestion && (
          <Button variant="secondary" onClick={suggestPassword}>Suggest strong password</Button>
        )}
        <Button
          variant="secondary"
          aria-pressed={visible}
          onClick={() => setVisible((isVisible) => !isVisible)}
        >
          {visible ? "Hide password" : "Show password"}
        </Button>
      </div>
      {allowSuggestion && (
        <p
          className={`text-sm ${noticeIsError ? "font-medium text-red-700" : "text-slate-600"}`}
          id={statusId}
          role={noticeIsError ? "alert" : "status"}
          aria-live="polite"
        >
          {notice}
        </p>
      )}
    </div>
  );
}
