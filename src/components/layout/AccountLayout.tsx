import { Outlet } from "react-router-dom";
import { AuthProvider } from "../../lib/auth";

/**
 * Wraps every route that needs an account. Lazy-loaded, which is what keeps the
 * Firebase SDK out of the landing page's bundle — nothing on the public home
 * page touches auth.
 */
export default function AccountLayout() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
}
