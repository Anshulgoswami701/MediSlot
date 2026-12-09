import { useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Alert, Button } from "./ui";

const roleNavigation = {
  patient: [{ to: "/dashboard/patient", label: "Appointments" }],
  doctor: [{ to: "/dashboard/doctor", label: "Appointments" }],
  admin: [
    { to: "/dashboard/admin", label: "Overview" },
    { to: "/dashboard/admin/appointments", label: "Appointments" },
    { to: "/dashboard/admin/doctors", label: "Doctors" },
  ],
};

export function DashboardLayout({ title = "Dashboard", children }) {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const items = roleNavigation[user?.role] || [];

  async function handleLogout() {
    setLogoutError("");
    try {
      await logout();
    } catch (error) {
      setLogoutError(error.message);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <a
        className="absolute left-4 top-[-4rem] z-50 rounded-control bg-ink px-4 py-3 font-semibold text-white focus:top-4"
        href="#dashboard-content"
      >
        Skip to main content
      </a>
      <header className="border-b border-border bg-surface px-page py-4 sm:px-page-wide">
        <div className="mx-auto flex max-w-dashboard flex-wrap items-center justify-between gap-3">
          <Link className="text-xl font-extrabold text-ink" to="/">
            Medi<span className="text-brand-700">Slot</span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-slate-700 sm:inline">
              {user?.full_name} · {user?.role}
            </span>
            <Button
              className="md:hidden"
              variant="secondary"
              aria-expanded={menuOpen}
              aria-controls="dashboard-navigation"
              onClick={() => setMenuOpen((isOpen) => !isOpen)}
            >
              {menuOpen ? "Close menu" : "Menu"}
            </Button>
            <Button className="hidden md:inline-flex" variant="secondary" onClick={handleLogout}>
              Sign out
            </Button>
          </div>
          <nav
            className={`${menuOpen ? "flex" : "hidden"} w-full flex-col gap-2 border-t border-slate-200 pt-3 md:flex md:w-auto md:flex-row md:border-0 md:pt-0`}
            aria-label="Dashboard"
            id="dashboard-navigation"
          >
            {items.map((item) => (
              <NavLink
                className={({ isActive }) => `rounded-control px-3 py-2 font-semibold ${isActive ? "bg-brand-50 text-brand-900" : "text-slate-700 hover:bg-slate-50"}`}
                key={item.to}
                onClick={() => setMenuOpen(false)}
                to={item.to}
              >
                {item.label}
              </NavLink>
            ))}
            <Button className="md:hidden" variant="secondary" onClick={handleLogout}>Sign out</Button>
          </nav>
        </div>
      </header>
      <main className="mx-auto grid max-w-dashboard gap-6 px-page py-8 sm:px-page-wide" id="dashboard-content">
        {logoutError && <Alert variant="error">{logoutError}</Alert>}
        <h1 className="text-page-title font-bold tracking-tight">{title}</h1>
        {children}
      </main>
    </div>
  );
}
