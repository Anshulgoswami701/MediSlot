import { Route, Routes } from "react-router-dom";
import { NotFound } from "./app/NotFound";
import { PublicLayout } from "./components/PublicLayout";
import { DoctorProfilePage } from "./features/doctors/DoctorProfilePage";
import { DoctorSearchPage } from "./features/doctors/DoctorSearchPage";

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
      <Route path="*" element={<RouteNotFound />} />
    </Routes>
  );
}

export default App;
