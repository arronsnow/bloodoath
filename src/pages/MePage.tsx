import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { doc, onSnapshot, collection, type DocumentData } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { useAuth } from "../lib/auth";
import { firestore, functions } from "../lib/firebase";
import { startOAuth, providerConfigured } from "../lib/oauth";

interface ProbeResult {
  region: string;
  results: { namespace: string; characters: number; sample: string[] }[];
}
interface SyncResult {
  status: "ok" | "unavailable";
  imported?: number;
  message?: string;
}

export default function MePage() {
  const { user, role, isAdmin, signOut, refreshRole } = useAuth();
  const location = useLocation();
  const [member, setMember] = useState<DocumentData | null>(null);
  const [characters, setCharacters] = useState<DocumentData[]>([]);
  const [claimMsg, setClaimMsg] = useState("");

  async function claimAdmin() {
    setClaimMsg("");
    try {
      await httpsCallable(functions(), "claimFirstAdmin")({});
      await refreshRole();
      setClaimMsg("You're the admin now.");
    } catch (e) {
      setClaimMsg(e instanceof Error ? e.message : "That didn't work.");
    }
  }

  const probe = (location.state as { probe?: ProbeResult } | null)?.probe;
  const sync = (location.state as { sync?: SyncResult } | null)?.sync;

  useEffect(() => {
    if (!user) return;
    const unsubMember = onSnapshot(doc(firestore(), "members", user.uid), (snap) => setMember(snap.data() ?? null));
    const unsubChars = onSnapshot(collection(firestore(), "members", user.uid, "characters"), (snap) =>
      setCharacters(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    );
    return () => {
      unsubMember();
      unsubChars();
    };
  }, [user]);

  if (!user) return null;
  const battlenet = member?.battlenet as { battletag?: string } | undefined;
  const discord = member?.discord as { username?: string } | undefined;

  return (
    <main id="top" className="account">
      <div className="wrap account-page">
        <header className="account-head">
          <div>
            <h1>{member?.displayName || user.displayName || "Your profile"}</h1>
            <p className="account-note">
              {role ? <span className="badge open">{role}</span> : null} {user.email ?? ""}
            </p>
          </div>
          <button className="btn btn-ghost" type="button" onClick={() => void signOut()}>
            Sign out
          </button>
        </header>

        {sync && (
          <p className={sync.status === "ok" ? "account-note" : "account-note account-warn"}>
            {sync.status === "ok" ? `Imported ${sync.imported} characters.` : sync.message}
          </p>
        )}

        <section className="account-card">
          <h2>Battle.net</h2>
          {battlenet?.battletag ? (
            <>
              <p className="account-note">
                Linked as <strong>{battlenet.battletag}</strong>.
              </p>
              <button className="btn btn-primary" type="button" onClick={() => startOAuth("battlenet", "sync", "/me")}>
                Sync characters
              </button>
              <p className="account-note account-fine">
                Blizzard doesn't issue refresh tokens, so syncing re-checks with Battle.net each time. It's usually
                invisible if you're already signed in there.
              </p>
            </>
          ) : (
            <>
              <p className="account-note">
                Link Battle.net to pull your characters across once Forever's profile API is live.
              </p>
              <button
                className="btn btn-primary"
                type="button"
                disabled={!providerConfigured("battlenet")}
                onClick={() => startOAuth("battlenet", "link", "/me")}
              >
                Link Battle.net
              </button>
            </>
          )}
        </section>

        <section className="account-card">
          <h2>Discord</h2>
          {discord?.username ? (
            <p className="account-note">
              Linked as <strong>{discord.username}</strong>. Officers use this to find you in the server.
            </p>
          ) : (
            <>
              <p className="account-note">
                The guild runs on Discord — link yours so officers know who you are in the server.
              </p>
              <button
                className="btn btn-ghost"
                type="button"
                disabled={!providerConfigured("discord")}
                onClick={() => startOAuth("discord", "link", "/me")}
              >
                Link Discord
              </button>
            </>
          )}
        </section>

        <section className="account-card">
          <h2>Characters</h2>
          {characters.length ? (
            <ul className="char-list">
              {characters.map((c) => (
                <li key={c.id}>
                  <strong>{c.name}</strong> <span className="account-fine">{c.realm}</span>
                  <span className="account-fine">
                    {" "}
                    · {c.level} {c.race} {c.class}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="account-note">
              No characters yet. Forever's profile API hasn't been confirmed, so imports are switched off until it is.
            </p>
          )}
        </section>

        {!isAdmin && (
          <section className="account-card">
            <h2>Claim admin</h2>
            <p className="account-note">
              One-time setup for a fresh project. Only works for the configured bootstrap email, only with a verified
              address, and only until somebody claims it.
            </p>
            <button className="btn btn-ghost" type="button" onClick={() => void claimAdmin()}>
              Claim admin
            </button>
            {claimMsg && <p className="account-note account-warn">{claimMsg}</p>}
          </section>
        )}

        {isAdmin && (
          <section className="account-card">
            <h2>Namespace probe</h2>
            <p className="account-note">
              Runs your Battle.net token against every candidate profile namespace and reports which ones return
              characters. Use a Forever beta account; the winner goes in <code>site/settings.wowNamespace</code>.
            </p>
            <button className="btn btn-ghost" type="button" onClick={() => startOAuth("battlenet", "probe", "/me")}>
              Probe namespaces
            </button>
            {probe && (
              <table className="probe-table">
                <thead>
                  <tr>
                    <th>Namespace</th>
                    <th>Characters</th>
                    <th>Sample</th>
                  </tr>
                </thead>
                <tbody>
                  {probe.results.length ? (
                    probe.results.map((r) => (
                      <tr key={r.namespace}>
                        <td>
                          <code>{r.namespace}</code>
                        </td>
                        <td>{r.characters}</td>
                        <td className="account-fine">{r.sample.join(", ") || "—"}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={3}>No namespace returned data for that account.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
