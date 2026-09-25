import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { collection, getDocs, limit, query, where, type Timestamp } from "firebase/firestore";
import { firestore } from "../lib/firebase";
import { avatarClass } from "../lib/avatars";

interface PublicProfile {
  username: string;
  displayName: string;
  photoURL: string | null;
  role: string;
  joinedAt?: Timestamp | null;
}

/**
 * Somebody's public face at /u/:username.
 *
 * Reads `publicProfiles`, never `members` — that collection is private to its
 * owner and the officers, and Firestore reads are all-or-nothing per document,
 * so the shareable fields live in their own collection written by a trigger.
 * Whatever is not mirrored there cannot leak from this page.
 */
export default function ProfilePage() {
  const { username = "" } = useParams();
  const [state, setState] = useState<"loading" | "found" | "missing" | "error">("loading");
  const [profile, setProfile] = useState<PublicProfile | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState("loading");

    // Matched on the lowercased key so /u/Grimfang and /u/grimfang are the
    // same person, exactly as the uniqueness index treats them.
    const q = query(
      collection(firestore(), "publicProfiles"),
      where("usernameKey", "==", username.trim().toLowerCase()),
      limit(1),
    );

    getDocs(q)
      .then((snap) => {
        if (cancelled) return;
        const doc = snap.docs[0];
        if (!doc) return setState("missing");
        setProfile(doc.data() as PublicProfile);
        setState("found");
      })
      .catch(() => !cancelled && setState("error"));

    return () => {
      cancelled = true;
    };
  }, [username]);

  if (state === "loading") return <main id="top" className="account" />;

  if (state !== "found" || !profile) {
    return (
      <main id="top" className="account">
        <div className="wrap account-panel">
          <h1>No such member</h1>
          <p className="account-note">
            {state === "error"
              ? "That profile couldn't be loaded. Try again in a moment."
              : `Nobody in Blood Oath goes by @${username}.`}
          </p>
          <Link className="btn btn-ghost" to="/">
            Back to the front page
          </Link>
        </div>
      </main>
    );
  }

  const joined = profile.joinedAt?.toDate?.();
  const initial = (profile.displayName || profile.username).trim().charAt(0).toUpperCase();

  return (
    <main id="top" className="account">
      <div className="wrap account-panel profile-public">
        <span className="avatar avatar-static avatar-lg">
          {profile.photoURL ? (
            <img src={profile.photoURL} alt="" className={avatarClass(profile.photoURL)} />
          ) : (
            <span className="avatar-initial">{initial}</span>
          )}
        </span>
        <h1>{profile.displayName}</h1>
        <p className="account-note">@{profile.username}</p>
        <p className="account-note">
          {profile.role && profile.role !== "member" ? (
            <span className="badge open">{profile.role}</span>
          ) : (
            <span className="badge">member</span>
          )}{" "}
          {joined && (
            <span className="account-fine">
              Sworn in {joined.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
            </span>
          )}
        </p>
      </div>
    </main>
  );
}
