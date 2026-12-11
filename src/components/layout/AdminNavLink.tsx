import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { onAuthStateChanged } from "firebase/auth";
import { firebaseAuth, firebaseEnabled } from "../../lib/firebase";

/**
 * The Admin entry in the main nav, for officers and admins.
 *
 * Reads Firebase directly rather than through useAuth, for the same reason
 * AccountChip does: AuthProvider wraps AccountLayout, which is the /me and
 * /admin routes, while the header renders on every page outside it. Calling
 * useAuth here throws on the landing page.
 *
 * The role comes off the ID token's claims, which is where the rules read it
 * from too. Not force-refreshed: a cached token is fine for deciding whether
 * to draw a link, and setRole revokes tokens on a change anyway.
 *
 * Its own lazily-loaded component so the Firebase SDK stays out of the first
 * bundle for signed-out visitors. Not a security boundary either way: the
 * route is gated by RequireOfficer and the data by the Firestore rules.
 */
export default function AdminNavLink({ onNavigate }: { onNavigate?: () => void }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!firebaseEnabled) return;
    return onAuthStateChanged(firebaseAuth(), async (u) => {
      if (!u) {
        setShow(false);
        return;
      }
      try {
        const { claims } = await u.getIdTokenResult();
        setShow(claims.role === "officer" || claims.role === "admin");
      } catch {
        // A token that will not resolve is not an officer as far as the nav
        // is concerned; the route behind it does the real check.
        setShow(false);
      }
    });
  }, []);

  if (!show) return null;
  return (
    <Link to="/admin" onClick={onNavigate}>
      Admin
    </Link>
  );
}
