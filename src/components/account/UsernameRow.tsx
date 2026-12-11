import { useEffect, useRef, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { firestore, functions } from "../../lib/firebase";

const RULES = /^[A-Za-z0-9_]{3,20}$/;

/**
 * Claim or change the unique handle.
 *
 * Lives with the sign-in methods rather than the profile: it is an identifier,
 * not a preference. The display name next to it is free text that may collide;
 * this one is unique and is what other people will address you by.
 */
export default function UsernameRow({ uid, username }: { uid: string; username?: string }) {
  const [handle, setHandle] = useState(username ?? "");
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);

  useEffect(() => setHandle((h) => (h ? h : (username ?? ""))), [username]);

  /*
   * Availability here is only a hint. The usernames index is world-readable so
   * the field can say "taken" as you type, but the claim itself is a
   * transaction in setUsername — between this check and the save somebody else
   * can take it, and only the transaction can settle that.
   */
  useEffect(() => {
    const wanted = handle.trim();
    if (!wanted || wanted === username) {
      setOk(null);
      setMsg("");
      return;
    }
    if (!RULES.test(wanted)) {
      setOk(false);
      setMsg("3–20 characters: letters, numbers and underscores.");
      return;
    }

    const mine = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const snap = await getDoc(doc(firestore(), "usernames", wanted.toLowerCase()));
        if (mine !== seq.current) return;
        const taken = snap.exists() && snap.get("uid") !== uid;
        setOk(!taken);
        setMsg(taken ? "Taken." : "Available.");
      } catch {
        if (mine === seq.current) setOk(null);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [handle, username, uid]);

  async function save() {
    setBusy(true);
    try {
      await httpsCallable(functions(), "setUsername")({ username: handle.trim() });
      setMsg("Saved.");
      setOk(true);
      setOpen(false);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save that.");
      setOk(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="link-row">
        <span className="link-brand">
          <span className="pw-glyph">@</span>
        </span>
        <div className="link-text">
          <strong>Username</strong>
          <span className="account-fine">
            {username ? `@${username}` : "Not set. This is your unique handle in the guild."}
          </span>
        </div>
        <div className="link-actions">
          <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setOpen((o) => !o)}>
            {username ? "Change" : "Claim one"}
          </button>
        </div>
      </div>

      {open && (
        <div className="pw-form">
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
            <span className={ok === false ? "account-fine account-warn" : "account-fine"}>
              {msg || "Letters, numbers and underscores. Others will see you as @yourname."}
            </span>
          </label>
          <button
            className="btn btn-primary"
            type="button"
            disabled={busy || !ok || handle.trim() === username}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : username ? "Change username" : "Claim username"}
          </button>
        </div>
      )}
    </>
  );
}
