import { Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./auth/ProtectedRoute";
import AppLayout from "./layout/AppLayout";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import StudentsPage from "./pages/StudentsPage";
import AttendancePage from "./pages/AttendancePage";
import VouchersPage from "./pages/VouchersPage";
import PaymentsPage from "./pages/PaymentsPage";
import DefaultersPage from "./pages/DefaultersPage";
import ReconciliationPage from "./pages/ReconciliationPage";
import ResultsPage from "./pages/ResultsPage";
import FeeSetupPage from "./pages/FeeSetupPage";
import AccountsPage from "./pages/AccountsPage";
import SettingsPage from "./pages/SettingsPage";
import { NotFound, Unauthorized } from "./pages/Misc";

const protect = (roles, page) => (
  <ProtectedRoute roles={roles}>{page}</ProtectedRoute>
);

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={protect(["admin", "teacher", "parent", "student"], <DashboardPage />)} />
        <Route path="students" element={protect(["admin", "teacher"], <StudentsPage />)} />
        <Route path="attendance" element={protect(["admin", "teacher", "parent", "student"], <AttendancePage />)} />
        <Route path="vouchers" element={protect(["admin", "parent", "student"], <VouchersPage />)} />
        <Route path="payments" element={protect(["admin", "parent"], <PaymentsPage />)} />
        <Route path="defaulters" element={protect(["admin"], <DefaultersPage />)} />
        <Route path="reconciliation" element={protect(["admin"], <ReconciliationPage />)} />
        <Route path="results" element={protect(["admin", "teacher", "parent", "student"], <ResultsPage />)} />
        <Route path="fee-setup" element={protect(["admin"], <FeeSetupPage />)} />
        <Route path="accounts" element={protect(["admin"], <AccountsPage />)} />
        <Route path="settings" element={protect(["admin", "teacher", "parent", "student"], <SettingsPage />)} />
        <Route path="unauthorized" element={<Unauthorized />} />
      </Route>
      <Route path="*" element={<ProtectedRoute><NotFound /></ProtectedRoute>} />
    </Routes>
  );
}
