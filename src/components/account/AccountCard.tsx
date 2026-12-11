import { useState } from "react";
import { Link } from "react-router-dom";
import { httpsCallable } from "firebase/functions";
import type { Timestamp } from "firebase/firestore";
import { functions } from "../../lib/firebase";

/**
 * The housekeeping nobody thinks about until they need it: when you joined,
 * where your public page is, and how to leave.
 *
 * Leaving matters more than it looks. Members could unlink every identity but
 * never actually delete anything, which left rows nobody could reach and a
 * username nobody could reclaim. The server callable does the real work; this
 * only makes sure it was meant.
 */
export default function AccountCard({
  joinedAt,
  username,
  onDeleted,
}: {
  joinedAt?: Timestamp | null;
  username?: string;
  onDeleted: () => void;
}) {
  const [arming, setArming] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const joined = joinedAt?.toDate?.();
  // Their own handle when they have one, so the confirmation is personal and
  // can't be muscle-memoried through. No browser confirm(): a modal dialog
  // would be the one thing on this page that can't be undone by clicking away.
  const phrase = username || "DELETE";

  async function remove() {
    setBusy(true);
    setErr("");
    try {
      await httpsCallable(functions(), "deleteAccount")({});
      onDeleted();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not delete that account.");
      setBusy(false);
    }
  }

  return (
    <section className="account-card">
      <h2>Account</h2>

      <div className="link-row">
        <div className="link-text">
          <strong>Member since</strong>
          <span className="account-fine">
            {joined
              ? joined.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })
              : "Unknown"}
          </span>
        </div>
      </div>

      <div className="link-row">
        <div className="link-text">
          <strong>Public profile</strong>
          <span className="account-fine">
            {username ? `honorboundguild.com/u/${username}` : "Claim a username to get one."}
          </span>
        </div>
        {username && (
          <div className="link-actions">
            <Link className="btn btn-ghost" to={`/u/${username}`}>
              View
            </Link>
          </div>
        )}
      </div>

      <div className="link-row danger-row">
        <div className="link-text">
          <strong>Delete account</strong>
          <span className="account-fine">
            Removes your profile, characters, username and every linked sign-in. It cannot be undone.
          </span>
        </div>
        <div className="link-actions">
          <button className="btn btn-ghost btn-danger" type="button" onClick={() => setArming((a) => !a)}>
            {arming ? "Cancel" : "Delete"}
          </button>
        </div>
      </div>

      {arming && (
        <div className="pw-form">
          <label className="field full">
            Type <code>{phrase}</code> to confirm
            <input value={typed} onChange={(e) => setTyped(e.target.value)} spellCheck={false} autoComplete="off" />
            {err && <span className="account-fine account-warn">{err}</span>}
          </label>
          <button
            className="btn btn-danger"
            type="button"
            disabled={busy || typed.trim() !== phrase}
            onClick={() => void remove()}
          >
            {busy ? "Deleting…" : "Delete my account"}
          </button>
        </div>
      )}
    </section>
  );
}
