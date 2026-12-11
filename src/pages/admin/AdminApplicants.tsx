import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, type DocumentData } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { firestore, functions } from "../../lib/firebase";
import { useContent } from "../../lib/content";
import { useAuth } from "../../lib/auth";
import { toRoster, mainOf } from "../../lib/characters";

/**
 * Applications waiting on a decision.
 *
 * The Discord notice links here rather than carrying its own Approve/Deny
 * buttons. A Discord interaction has to be answered within three seconds and
 * a cold start alone took 2.55s of that; here there is no clock, so an
 * application can sit until somebody is ready to look at it properly.
 *
 * Officers see the whole picture before deciding -- the character, the alts,
 * when they joined -- which a chat message never had room for.
 */
export default function AdminApplicants() {
  const { classes, join } = useContent();
  const [members, setMembers] = useState<DocumentData[] | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const { isAdmin } = useAuth();

  useEffect(
    () =>
      onSnapshot(
        collection(firestore(), "members"),
        (snap) => setMembers(snap.docs.map((d) => ({ uid: d.id, ...d.data() }))),
        (e) => setMsg(e.message),
      ),
    [],
  );

  const pending = useMemo(
    () =>
      (members ?? []).filter(
        (m) => m.applicationStatus !== "approved" && m.applicationStatus !== "denied",
      ),
    [members],
  );

  const decided = useMemo(
    () =>
      (members ?? [])
        .filter((m) => m.applicationStatus === "approved" || m.applicationStatus === "denied")
        .sort((a, b) =>
          String(b.decidedAt?.seconds ?? 0).localeCompare(String(a.decidedAt?.seconds ?? 0)),
        ),
    [members],
  );

  /*
   * Deleting somebody else's account, which is why it asks first. Denying an
   * application leaves the person intact; this does not, and there is nothing
   * to undo it with.
   */
  async function remove(uid: string, name: string) {
    if (!confirm(`Permanently delete ${name}'s account? This cannot be undone.`)) return;
    setBusy(uid);
    setMsg("");
    try {
      await httpsCallable(functions(), "removeMember")({ uid });
      setMsg(`${name} removed.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not remove that account.");
    } finally {
      setBusy("");
    }
  }

  async function decide(uid: string, decision: "approve" | "deny") {
    setBusy(uid);
    setMsg("");
    try {
      await httpsCallable(functions(), "decideApplication")({ uid, decision });
      setMsg(decision === "approve" ? "Approved. They are a member now." : "Denied.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not apply that.");
    } finally {
      setBusy("");
    }
  }

  /** Race, class and spec art, so a row shows the character rather than listing it. */
  const art = (c: { race: string; gender: "male" | "female"; className: string; spec: string }) => {
    const cls = classes.find((x) => x.name === c.className);
    const race = join.races.find((r) => r.name === c.race);
    return [
      race && { name: c.race, icon: race.icons[c.gender] },
      cls,
      cls?.specs.find((sp) => sp.name === c.spec),
    ].filter(Boolean) as { name: string; icon: string }[];
  };

  const row = (m: DocumentData, actionable: boolean) => {
    const roster = toRoster(m);
    const main = mainOf(roster);
    const alts = roster.characters.length - (main ? 1 : 0);

    return (
      <div className="rolling" key={m.uid as string}>
        <span className="rolling-who">
          <strong>{(m.displayName as string) || "Unnamed"}</strong>
          <span className="account-fine">
            {main
              ? `${[main.firstName, main.lastName].filter(Boolean).join(" ")} · ${main.race} ${main.className}${
                  main.spec ? ` (${main.spec})` : ""
                }`
              : "No character declared"}
            {alts > 0 ? ` · ${alts} alt${alts === 1 ? "" : "s"}` : ""}
          </span>
        </span>
        {main && (
          <span className="rolling-art">
            {art(main).map((a) => (
              <img key={a.name} src={a.icon} alt="" title={a.name} loading="lazy" />
            ))}
          </span>
        )}
        <span className="rolling-actions">
          {actionable ? (
            <>
              <button
                className="btn btn-primary"
                type="button"
                disabled={busy === m.uid}
                onClick={() => void decide(m.uid as string, "approve")}
              >
                {busy === m.uid ? "Working…" : "Approve"}
              </button>
              <button
                className="btn btn-ghost"
                type="button"
                disabled={busy === m.uid}
                onClick={() => void decide(m.uid as string, "deny")}
              >
                Deny
              </button>
            </>
          ) : (
            <>
              <span className={m.applicationStatus === "approved" ? "badge open" : "badge"}>
                {m.applicationStatus === "approved" ? "Approved" : "Denied"}
                {m.decidedByName ? ` · ${m.decidedByName as string}` : ""}
              </span>
              {isAdmin && (
                <button
                  className="btn btn-ghost"
                  type="button"
                  disabled={busy === m.uid}
                  onClick={() => void remove(m.uid as string, (m.displayName as string) || "this account")}
                >
                  Delete account
                </button>
              )}
            </>
          )}
        </span>
      </div>
    );
  };

  return (
    <>
      <h2>Applicants</h2>
      <p className="account-note">
        Everyone waiting on a decision. Approving sets them to member and signs them out, so the change takes
        effect at once rather than in an hour. Denying leaves the account alone but takes them off the public
        roster.
      </p>
      {msg && <p className="account-fine">{msg}</p>}

      <section className="account-card">
        <h3>Waiting ({pending.length})</h3>
        {members === null ? (
          <p className="account-fine">Loading…</p>
        ) : pending.length ? (
          pending.map((m) => row(m, true))
        ) : (
          <p className="account-fine">Nobody is waiting. New sign-ups appear here and in Discord.</p>
        )}
      </section>

      {decided.length > 0 && (
        <section className="account-card">
          <h3>Decided</h3>
          {decided.map((m) => row(m, false))}
        </section>
      )}
    </>
  );
}
