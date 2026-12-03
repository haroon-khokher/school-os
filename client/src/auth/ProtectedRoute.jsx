import { Navigate, useLocation } from "react-router-dom";
import { Loading } from "../ui";
import { useAuth } from "./useAuth";

/** Redirects to login when signed out, and to "not allowed" when the role does not match. */
export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Loading label="Checking your session..." />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/unauthorized" replace />;
  return children;
}
