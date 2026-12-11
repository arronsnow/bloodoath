import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { onAuthStateChanged, type User } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { firebaseAuth, firebaseEnabled, firestore } from "../../lib/firebase";
import { avatarClass } from "../../lib/avatars";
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
  const [photo, setPhoto] = useState<string | null>(null);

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

  /*
   * The picture comes from the member document, not from the auth record.
   *
   * updateProfile only mirrors a photoURL to the auth record when it is an
   * absolute URL, because that is all `auth.updateUser` will accept -- and
   * most members pick a bundled preset, whose value is a path like
   * /assets/icons/races/orc-male.webp. Reading the auth record would show an
   * initial to exactly the people who did choose a picture.
   *
   * A live subscription rather than a one-off read, so changing the avatar
   * updates the header without a reload.
   */
  useEffect(() => {
    if (!firebaseEnabled || !user) {
      setPhoto(null);
      return;
    }
    return onSnapshot(
      doc(firestore(), "members", user.uid),
      (snap) => setPhoto((snap.data()?.photoURL as string) ?? null),
      () => setPhoto(null),
    );
  }, [user]);

  // A stale session record resolves to no user, which puts the header back
  // exactly as a signed-out visitor sees it — including the way in.
  if (!ready || !user)
    return (
      <>
        <Link className="btn btn-ghost nav-signin" to="/login">
          Sign in
        </Link>
        <ApplyButton />
      </>
    );

  const name = user.displayName?.trim().split(/\s+/)[0] || user.email || "Account";
  // The auth record still wins for a real upload, which lands there too.
  const src = photo ?? user.photoURL;

  /*
   * The picture they chose, from the Auth profile rather than the member
   * document: updateProfile writes both, and this reads the one that arrives
   * with the session, so the chip is right on the first frame with no extra
   * Firestore read on every page.
   *
   * The initial is the fallback, not a spinner. Plenty of members will never
   * set a picture, and a blank circle on every page would be worse than a
   * letter.
   */
  return (
    <Link className="account-chip" to="/me" aria-label={`Your profile (${user.email ?? name})`}>
      <span className="account-chip-avatar" aria-hidden="true">
        {src ? (
          <img src={src} alt="" className={avatarClass(src)} />
        ) : (
          <span className="account-chip-initial">{name.charAt(0).toUpperCase()}</span>
        )}
      </span>
      <span className="account-chip-name">{name}</span>
    </Link>
  );
}
