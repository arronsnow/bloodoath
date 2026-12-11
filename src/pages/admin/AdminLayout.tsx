import { NavLink, Outlet } from "react-router-dom";
import { COLLECTIONS } from "../../lib/adminSchemas";
import { useAuth } from "../../lib/auth";

export default function AdminLayout() {
  const { role } = useAuth();

  return (
    <main id="top" className="account admin">
      <div className="wrap admin-shell">
        <aside className="admin-nav">
          <h1>Admin</h1>
          <p className="account-fine">Signed in as {role}</p>
          <nav>
            <NavLink to="/admin" end className={({ isActive }) => (isActive ? "on" : "")}>
              Overview
            </NavLink>
            <NavLink to="/admin/settings" className={({ isActive }) => (isActive ? "on" : "")}>
              Site settings
            </NavLink>
            <NavLink to="/admin/roster" className={({ isActive }) => (isActive ? "on" : "")}>
              Roster
            </NavLink>
            <NavLink to="/admin/applicants" className={({ isActive }) => (isActive ? "on" : "")}>
              Applicants
            </NavLink>
            {COLLECTIONS.map((c) => (
              <NavLink key={c.key} to={`/admin/${c.key}`} className={({ isActive }) => (isActive ? "on" : "")}>
                {c.title}
              </NavLink>
            ))}
          </nav>
          <a className="account-fine" href="/">
            ← Back to the site
          </a>
        </aside>
        <section className="admin-body">
          <Outlet />
        </section>
      </div>
    </main>
  );
}
