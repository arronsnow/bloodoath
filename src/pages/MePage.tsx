import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { doc, onSnapshot, collection, type DocumentData } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { useAuth } from "../lib/auth";
import { firestore, functions } from "../lib/firebase";
import { startOAuth, providerConfigured } from "../lib/oauth";
import { useContent } from "../lib/content";
import ProviderIcon from "../components/ui/ProviderIcon";
import ProfileCard from "../components/account/ProfileCard";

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
  const { site } = useContent();
  const location = useLocation();
  const [member, setMember] = useState<DocumentData | null>(null);
  const [characters, setCharacters] = useState<DocumentData[]>([]);
  const [msg, setMsg] = useState("");

  const probe = (location.state as { probe?: ProbeResult } | null)?.probe;
  const sync = (location.state as { sync?: SyncResult } | null)?.sync;

  useEffect(() => {
    if (!user) return;
    const unsubMember = onSnapshot(doc(firestore(), "members", user.uid), (s) => setMember(s.data() ?? null));
    const unsubChars = onSnapshot(collection(firestore(), "members", user.uid, "characters"), (s) =>
      setCharacters(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
    );
    return () => {
      unsubMember();
      unsubChars();
    };
  }, [user]);

  if (!user) return null;

  const name = (member?.displayName as string | undefined) ?? user.displayName ?? undefined;
  const photoURL = (member?.photoURL as string | undefined) ?? user.photoURL;
  const initial = (name || user.email || "?").trim().charAt(0).toUpperCase();
  const battlenet = member?.battlenet as { battletag?: string } | undefined;
  const discord = member?.discord as { username?: string } | undefined;
  /** You cannot unlink the identity you sign in with — it is how you get back in. */
  const signedInWith = (p: string) => user.uid.startsWith(`${p}:`);

  async function unlink(provider: "discord" | "battlenet") {
    const label = provider === "discord" ? "Discord" : "Battle.net";
    const extra = provider === "battlenet" ? " Imported characters will be removed too." : "";
    if (!confirm(`Unlink ${label}?${extra}`)) return;
    setMsg("");
    try {
      await httpsCallable(functions(), "unlinkProvider")({ provider });
      setMsg(`${label} unlinked.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not unlink that.");
    }
  }

  async function claimAdmin() {
    setMsg("");
    try {
      await httpsCallable(functions(), "claimFirstAdmin")({});
      await refreshRole();
      setMsg("You're the admin now.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "That didn't work.");
    }
  }

  return (
    <main id="top" className="account">
      <div className="wrap account-page">
        <header className="account-head">
          <div className="account-identity">
            <span className="avatar avatar-static">
              {photoURL ? <img src={photoURL} alt="" /> : <span className="avatar-initial">{initial}</span>}
            </span>
            <div>
              <h1>{name || "Your profile"}</h1>
              <p className="account-note">
                {role ? <span className={`badge ${role === "member" ? "" : "open"}`}>{role}</span> : null}{" "}
                {user.email ?? ""}
              </p>
            </div>
          </div>
          <button className="btn btn-ghost" type="button" onClick={() => void signOut()}>
            Sign out
          </button>
        </header>

        {msg && <p className="account-note">{msg}</p>}
        {sync && (
          <p className={sync.status === "ok" ? "account-note" : "account-note account-warn"}>
            {sync.status === "ok" ? `Imported ${sync.imported} characters.` : sync.message}
          </p>
        )}

        <ProfileCard uid={user.uid} displayName={name} photoURL={photoURL} />

        <section className="account-card linked">
          <h2>Linked accounts</h2>

          <div className="link-row">
            <span className="link-brand bnet">
              <ProviderIcon provider="battlenet" size={20} />
            </span>
            <div className="link-text">
              <strong>Battle.net</strong>
              <span className="account-fine">
                {battlenet?.battletag ?? "Not linked — needed to import characters."}
              </span>
            </div>
            <div className="link-actions">
              {battlenet?.battletag ? (
                <>
                  <button
                    className="btn btn-primary"
                    type="button"
                    onClick={() => startOAuth("battlenet", "sync", "/me")}
                  >
                    Sync characters
                  </button>
                  {!signedInWith("battlenet") && (
                    <button className="btn btn-ghost" type="button" onClick={() => void unlink("battlenet")}>
                      Unlink
                    </button>
                  )}
                </>
              ) : (
                <button
                  className="btn btn-ghost"
                  type="button"
                  disabled={!providerConfigured("battlenet")}
                  onClick={() => startOAuth("battlenet", "link", "/me")}
                >
                  Link
                </button>
              )}
            </div>
          </div>

          <div className="link-row">
            <span className="link-brand discord">
              <ProviderIcon provider="discord" size={20} />
            </span>
            <div className="link-text">
              <strong>Discord</strong>
              <span className="account-fine">
                {discord?.username ?? "Not linked — how officers find you in the server."}
              </span>
            </div>
            <div className="link-actions">
              {discord?.username ? (
                !signedInWith("discord") && (
                  <button className="btn btn-ghost" type="button" onClick={() => void unlink("discord")}>
                    Unlink
                  </button>
                )
              ) : (
                <button
                  className="btn btn-ghost"
                  type="button"
                  disabled={!providerConfigured("discord")}
                  onClick={() => startOAuth("discord", "link", "/me")}
                >
                  Link
                </button>
              )}
            </div>
          </div>

          {(signedInWith("discord") || signedInWith("battlenet")) && (
            <p className="account-fine">
              You sign in with {signedInWith("discord") ? "Discord" : "Battle.net"}, so that one can't be
              unlinked — it's how you get back in.
            </p>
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

        {/* Only on a fresh project, and only until somebody takes it. Every
            member used to see this, which was confusing and pointless. */}
        {!isAdmin && !site.adminClaimed && (
          <section className="account-card">
            <h2>Claim admin</h2>
            <p className="account-note">
              First-run setup: nobody administers this site yet. Only the configured bootstrap address can claim it.
            </p>
            <button className="btn btn-ghost" type="button" onClick={() => void claimAdmin()}>
              Claim admin
            </button>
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
