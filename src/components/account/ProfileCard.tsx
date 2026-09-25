import { useEffect, useRef, useState } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { firestore, functions } from "../../lib/firebase";
import AvatarPicker from "./AvatarPicker";

const RULES = /^[A-Za-z0-9_]{3,20}$/;

/**
 * The bits of a profile a member owns: their picture and the name the guild
 * sees. Both are plain fields on their own member doc, which the security rules
 * already let them write — nothing privileged is reachable from here.
 */
export default function ProfileCard({
  uid,
  displayName,
  photoURL,
  username,
}: {
  uid: string;
  displayName?: string;
  photoURL?: string | null;
  username?: string;
}) {
  const [name, setName] = useState(displayName ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const [handle, setHandle] = useState(username ?? "");
  const [handleMsg, setHandleMsg] = useState("");
  const [handleOk, setHandleOk] = useState<boolean | null>(null);
  const [handleBusy, setHandleBusy] = useState(false);
  const checkSeq = useRef(0);

  useEffect(() => setHandle((h) => (h ? h : (username ?? ""))), [username]);

  /*
   * Availability is only a hint. The usernames index is world-readable so the
   * form can say "taken" before submitting, but the claim itself is a
   * transaction in setUsername — between this check and the save, somebody else
   * can take it, and only the transaction can settle that.
   */
  useEffect(() => {
    const wanted = handle.trim();
    if (!wanted || wanted === username) {
      setHandleOk(null);
      setHandleMsg("");
      return;
    }
    if (!RULES.test(wanted)) {
      setHandleOk(false);
      setHandleMsg("3–20 characters: letters, numbers and underscores.");
      return;
    }

    const seq = ++checkSeq.current;
    const t = setTimeout(async () => {
      try {
        const snap = await getDoc(doc(firestore(), "usernames", wanted.toLowerCase()));
        if (seq !== checkSeq.current) return;
        const taken = snap.exists() && snap.get("uid") !== uid;
        setHandleOk(!taken);
        setHandleMsg(taken ? "Taken." : "Available.");
      } catch {
        if (seq === checkSeq.current) setHandleOk(null);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [handle, username, uid]);

  async function saveUsername() {
    setHandleBusy(true);
    try {
      await httpsCallable(functions(), "setUsername")({ username: handle.trim() });
      setHandleMsg("Saved.");
      setHandleOk(true);
    } catch (e) {
      setHandleMsg(e instanceof Error ? e.message : "Could not save that.");
      setHandleOk(false);
    } finally {
      setHandleBusy(false);
    }
  }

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
      await setDoc(doc(firestore(), "members", uid), { displayName: trimmed }, { merge: true });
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
        Username
        <input
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          maxLength={20}
          placeholder="grimfang"
          autoComplete="username"
          spellCheck={false}
        />
        <span className={handleOk === false ? "account-fine account-warn" : "account-fine"}>
          {handleMsg || "Your unique handle. Letters, numbers and underscores."}
        </span>
      </label>
      <div className="admin-row-footer">
        <button
          className="btn btn-primary"
          type="button"
          disabled={handleBusy || !handleOk || handle.trim() === username}
          onClick={() => void saveUsername()}
        >
          {handleBusy ? "Saving…" : username ? "Change username" : "Claim username"}
        </button>
      </div>

      <label className="field full">
        Display name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        <span className="account-fine">What the guild sees. Character names are separate.</span>
      </label>
      <div className="admin-row-footer">
        <button className="btn btn-primary" type="button" disabled={!dirty || busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save name"}
        </button>
        {msg && <span className="account-fine">{msg}</span>}
      </div>

      <AvatarPicker uid={uid} current={photoURL} displayName={displayName} />
    </section>
  );
}
