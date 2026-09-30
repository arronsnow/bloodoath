import { useEffect, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { functions } from "../../lib/firebase";
import AvatarPicker from "./AvatarPicker";

/**
 * The bits of a profile a member owns: their picture and the name the guild
 * sees.
 *
 * Both go through the `updateProfile` callable rather than a direct Firestore
 * write, because both are mirrored to the public profile and there is no
 * trigger to catch the change. The security rules deny members these two
 * fields for exactly that reason.
 */
export default function ProfileCard({
  uid,
  displayName,
  photoURL,
}: {
  uid: string;
  displayName?: string;
  photoURL?: string | null;
}) {
  const [name, setName] = useState(displayName ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // Keep in step when the member doc arrives or changes elsewhere, but never
  // stomp on what is being typed.
  useEffect(() => {
    setName((n) => (n ? n : (displayName ?? "")));
  }, [displayName]);

  const dirty = name.trim() !== (displayName ?? "").trim();

  async function save() {
    const trimmed = name.trim();
    if (trimmed.length < 2) return setMsg("Display names need at least 2 characters.");
    setBusy(true);
    setMsg("");
    try {
      await httpsCallable(functions(), "updateProfile")({ displayName: trimmed });
      setMsg("Saved.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save that.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="account-card">
      <h2>Profile</h2>

      <label className="field full">
        Display name
        {/* Button on the input's own row: stacked, it left a band of dead
            space under a single line of text. */}
        <span className="field-row">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <button className="btn btn-primary" type="button" disabled={!dirty || busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Save name"}
          </button>
        </span>
        <span className="account-fine">
          What the guild sees. Character names are separate.
          {msg ? ` ${msg}` : ""}
        </span>
      </label>

      <AvatarPicker uid={uid} current={photoURL} displayName={displayName} />
    </section>
  );
}
