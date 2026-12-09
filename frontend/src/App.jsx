import { Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "./app/ProtectedRoute";
import { NotFound } from "./app/NotFound";
import { DashboardLayout } from "./components/DashboardLayout";
import { PublicLayout } from "./components/PublicLayout";
import { PatientAppointmentsPage } from "./features/appointments/PatientAppointmentsPage";
import { AdminAppointmentsPage } from "./features/admin/AdminAppointmentsPage";
import { AdminDashboardPage } from "./features/admin/AdminDashboardPage";
import { AdminDoctorsPage } from "./features/admin/AdminDoctorsPage";
import { DoctorAvailabilityPage } from "./features/admin/DoctorAvailabilityPage";
import { DoctorAppointmentsPage } from "./features/doctor-dashboard/DoctorAppointmentsPage";
import { DoctorProfilePage } from "./features/doctors/DoctorProfilePage";
import { DoctorSearchPage } from "./features/doctors/DoctorSearchPage";
import { ForgotPasswordPage } from "./features/auth/ForgotPasswordPage";
import { LoginPage } from "./features/auth/LoginPage";
import { RegisterPage } from "./features/auth/RegisterPage";
import { ResetPasswordPage } from "./features/auth/ResetPasswordPage";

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
            <DoctorSearchPage />
          </PublicLayout>
        )}
      />
      <Route
        path="/doctors/:doctorId"
        element={(
          <PublicLayout>
            <DoctorProfilePage />
          </PublicLayout>
        )}
      />
      <Route
        path="/login"
        element={(
          <PublicLayout>
            <LoginPage />
          </PublicLayout>
        )}
      />
      <Route
        path="/register"
        element={(
          <PublicLayout>
            <RegisterPage />
          </PublicLayout>
        )}
      />
      <Route
        path="/forgot-password"
        element={(
          <PublicLayout>
            <ForgotPasswordPage />
          </PublicLayout>
        )}
      />
      <Route
        path="/reset-password/:token"
        element={(
          <PublicLayout>
            <ResetPasswordPage />
          </PublicLayout>
        )}
      />
      <Route
        path="/dashboard/patient"
        element={(
          <ProtectedRoute roles={["patient"]}>
            <DashboardLayout title="My appointments">
              <PatientAppointmentsPage />
            </DashboardLayout>
          </ProtectedRoute>
        )}
      />
      <Route
        path="/dashboard/doctor"
        element={(
          <ProtectedRoute roles={["doctor"]}>
            <DashboardLayout title="Doctor appointments">
              <DoctorAppointmentsPage />
            </DashboardLayout>
          </ProtectedRoute>
        )}
      />
      <Route
        path="/dashboard/admin"
        element={(
          <ProtectedRoute roles={["admin"]}>
            <DashboardLayout title="Admin dashboard">
              <AdminDashboardPage />
            </DashboardLayout>
          </ProtectedRoute>
        )}
      />
      <Route
        path="/dashboard/admin/appointments"
        element={(
          <ProtectedRoute roles={["admin"]}>
            <DashboardLayout title="Appointment management">
              <AdminAppointmentsPage />
            </DashboardLayout>
          </ProtectedRoute>
        )}
      />
      <Route
        path="/dashboard/admin/doctors"
        element={(
          <ProtectedRoute roles={["admin"]}>
            <DashboardLayout title="Doctor management">
              <AdminDoctorsPage />
            </DashboardLayout>
          </ProtectedRoute>
        )}
      />
      <Route
        path="/dashboard/admin/doctors/:doctorId/availability"
        element={(
          <ProtectedRoute roles={["admin"]}>
            <DashboardLayout title="Doctor availability">
              <DoctorAvailabilityPage />
            </DashboardLayout>
          </ProtectedRoute>
        )}
      />
      <Route path="*" element={<RouteNotFound />} />
    </Routes>
  );
}

export default App;
