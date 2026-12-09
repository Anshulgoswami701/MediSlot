import { useId } from "react";

const buttonStyles = {
  primary: "bg-teal-700 text-white hover:bg-teal-800 focus-visible:outline-teal-600",
  secondary: "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 focus-visible:outline-teal-600",
  danger: "bg-red-700 text-white hover:bg-red-800 focus-visible:outline-red-600",
};

export function Button({
  children,
  variant = "primary",
  className = "",
  type = "button",
  ...props
}) {
  return (
    <button
      className={`inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${buttonStyles[variant] || buttonStyles.primary} ${className}`}
      type={type}
      {...props}
    >
      {children}
    </button>
  );
}

export function Input({
  label,
  id,
  hint,
  error,
  className = "",
  ...props
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;

  return (
    <div className="grid gap-1.5">
      {label && <label className="font-semibold text-slate-800" htmlFor={inputId}>{label}</label>}
      <input
        id={inputId}
        className={`min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-500 focus-visible:border-teal-700 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600 ${error ? "border-red-700" : ""} ${className}`}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
        {...props}
      />
      {hint && <p className="text-sm text-slate-600" id={hintId}>{hint}</p>}
      {error && <p className="text-sm font-medium text-red-700" id={errorId}>{error}</p>}
    </div>
  );
}

export function Select({
  label,
  id,
  hint,
  error,
  children,
  className = "",
  ...props
}) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const hintId = hint ? `${selectId}-hint` : undefined;
  const errorId = error ? `${selectId}-error` : undefined;

  return (
    <div className="grid gap-1.5">
      {label && <label className="font-semibold text-slate-800" htmlFor={selectId}>{label}</label>}
      <select
        id={selectId}
        className={`min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 focus-visible:border-teal-700 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-teal-600 ${error ? "border-red-700" : ""} ${className}`}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
        {...props}
      >
        {children}
      </select>
      {hint && <p className="text-sm text-slate-600" id={hintId}>{hint}</p>}
      {error && <p className="text-sm font-medium text-red-700" id={errorId}>{error}</p>}
    </div>
  );
}

export function Card({ as: Element = "section", className = "", children, ...props }) {
  return (
    <Element
      className={`rounded-2xl border border-slate-200 bg-white p-6 shadow-sm ${className}`}
      {...props}
    >
      {children}
    </Element>
  );
}

export function Alert({ title, children, variant = "info", className = "", ...props }) {
  const role = variant === "error" ? "alert" : "status";
  const styles = variant === "error"
    ? "border-red-200 bg-red-50 text-red-900"
    : variant === "success"
      ? "border-teal-200 bg-teal-50 text-teal-900"
      : "border-slate-200 bg-slate-50 text-slate-800";

  return (
    <div className={`rounded-lg border p-4 ${styles} ${className}`} role={role} {...props}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? "mt-1" : ""}>{children}</div>}
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="text-xs font-bold tracking-[0.14em] text-teal-800">{eyebrow}</p>}
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-slate-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Spinner({ label = "Loading..." }) {
  return (
    <div className="flex items-center gap-3 text-slate-600" role="status" aria-live="polite">
      <span className="size-5 animate-spin rounded-full border-2 border-slate-300 border-t-teal-700" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      {children && <p className="max-w-prose text-slate-600">{children}</p>}
      {action}
    </div>
  );
}
