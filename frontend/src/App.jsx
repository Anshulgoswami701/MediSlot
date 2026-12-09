import { Route, Routes } from "react-router-dom";
import { NotFound } from "./app/NotFound";
import { PublicLayout } from "./components/PublicLayout";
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
      <Route path="*" element={<RouteNotFound />} />
    </Routes>
  );
}

export default App;
