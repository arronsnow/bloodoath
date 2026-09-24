import { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { firebaseAuth, firebaseEnabled } from "../../lib/firebase";
import ApplyButton from "./ApplyButton";

/**
 * Header account control. Lazy-loaded, and only mounted when a persisted
 * session was detected, so a logged-out visitor never downloads the Firebase
 * SDK and sees the approved header unchanged.
 *
 * Falls back to the Apply button whenever there turns out to be no user — a
 * stale IndexedDB entry must not leave a hole in the nav.
 */
export default function AccountChip() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!firebaseEnabled) {
      setReady(true);
      return;
    }
    return onAuthStateChanged(firebaseAuth(), (u) => {
      setUser(u);
      setReady(true);
    });
  }, []);

  if (!ready || !user) return <ApplyButton />;

  const name = user.displayName?.trim().split(/\s+/)[0] || user.email || "Account";

  return (
    <a className="account-chip" href="/me" aria-label={`Your profile (${user.email ?? name})`}>
      <span className="account-chip-dot" aria-hidden="true" />
      <span className="account-chip-name">{name}</span>
    </a>
  );
}
