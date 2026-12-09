import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Alert, Button } from "./ui";

export function PublicLayout({ children }) {
  const { status, user, logout } = useAuth();
  const navigate = useNavigate();
  const [logoutError, setLogoutError] = useState("");
  const [logoutPending, setLogoutPending] = useState(false);

  async function handleLogout() {
    setLogoutPending(true);
    setLogoutError("");
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      setLogoutError(error.message);
    } finally {
      setLogoutPending(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <a
        className="absolute left-4 top-[-4rem] z-50 rounded-control bg-ink px-4 py-3 font-semibold text-white focus:top-4"
        href="#main-content"
      >
        Skip to main content
      </a>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-page py-4 sm:px-page-wide lg:px-16">
        <Link className="text-2xl font-extrabold tracking-tight text-ink" to="/" aria-label="MediSlot home">
          Medi<span className="text-brand-700">Slot</span>
        </Link>
        <span className="hidden text-sm text-muted md:block">Clinic appointments, made simpler</span>
        <nav className="flex items-center gap-3" aria-label="Account">
          {status === "authenticated" ? (
            <>
              <span className="hidden text-sm text-slate-700 sm:inline">{user.full_name}</span>
              <Link className="font-semibold text-brand-800 hover:underline" to="/dashboard">Dashboard</Link>
              <Button disabled={logoutPending} variant="secondary" onClick={handleLogout}>
                {logoutPending ? "Signing out..." : "Sign out"}
              </Button>
            </>
          ) : (
            <>
              <Link className="font-semibold text-brand-800 hover:underline" to="/login">Sign in</Link>
              <Link
                className="rounded-control bg-brand-700 px-3 py-2 font-semibold text-white hover:bg-brand-800"
                to="/register"
              >
                Create account
              </Link>
            </>
          )}
        </nav>
      </header>
      {logoutError && (
        <div className="mx-auto mt-4 w-full max-w-content px-page sm:px-page-wide">
          <Alert variant="error">{logoutError}</Alert>
        </div>
      )}
      <main className="mx-auto w-full max-w-content flex-1 px-page py-8 sm:px-page-wide sm:py-12" id="main-content">
        {children}
      </main>
      <footer className="px-page py-6 text-center text-sm text-muted">
        MediSlot Clinic Appointment System
      </footer>
    </div>
  );
}
