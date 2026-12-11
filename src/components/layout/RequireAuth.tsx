import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth, type Role } from "../../lib/auth";
import { firebaseEnabled } from "../../lib/firebase";

/**
 * Gate for the member and admin areas. This is convenience only — Firestore
 * security rules are what actually protect the data.
 *
 * The refused screen always offers a way out. Without one it is a dead end:
 * the only sign-out button lives on /me, so a signed-in user who is refused
 * here would have no way to switch accounts.
 */
/*
 * Defaults to `applicant`, not `member`: an applicant is a signed-in person
 * waiting on the officers, and shutting them out of their own profile while
 * they wait would be the wrong door entirely. Areas that need a decided
 * member ask for one explicitly.
 */
export default function RequireAuth({ minRole = "applicant" }: { minRole?: Role }) {
  const { user, role, loading, signOut } = useAuth();
  const location = useLocation();

  if (!firebaseEnabled) return <Navigate to="/login" replace />;
  if (loading) return <main id="top" className="account" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  const rank: Record<Role, number> = { applicant: 0, member: 1, officer: 2, admin: 3 };
  if (!role || rank[role] < rank[minRole]) {
    return (
      <main id="top" className="account">
        <div className="wrap account-panel">
          <h1>Not your door</h1>
          {role ? (
            <p className="account-note">
              You're signed in as <strong>{user.email ?? user.displayName}</strong> with {role} access. That area
              needs {minRole}.
            </p>
          ) : (
            <p className="account-note">
              You're signed in as <strong>{user.email ?? user.displayName}</strong>, but your account hasn't been
              given a role yet. An officer can sort that out.
            </p>
          )}
          <div className="provider-stack">
            <a className="btn btn-ghost" href="/">
              Back to the site
            </a>
            <button className="btn btn-ghost" type="button" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        </div>
      </main>
    );
  }

  return <Outlet />;
}
