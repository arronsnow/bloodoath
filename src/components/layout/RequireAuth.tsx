import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth, type Role } from "../../lib/auth";
import { firebaseEnabled } from "../../lib/firebase";

/**
 * Gate for the member and admin areas. This is convenience only — Firestore
 * security rules are what actually protect the data.
 */
export default function RequireAuth({ minRole = "member" }: { minRole?: Role }) {
  const { user, role, loading } = useAuth();
  const location = useLocation();

  if (!firebaseEnabled) return <Navigate to="/login" replace />;
  if (loading) return <main id="top" className="account" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  const rank: Record<Role, number> = { member: 0, officer: 1, admin: 2 };
  if (!role || rank[role] < rank[minRole]) {
    return (
      <main id="top" className="account">
        <div className="wrap account-panel">
          <h1>Not your door</h1>
          <p className="account-note">That area needs {minRole} access.</p>
        </div>
      </main>
    );
  }

  return <Outlet />;
}
