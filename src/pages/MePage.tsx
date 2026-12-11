import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { doc, onSnapshot, collection, type DocumentData, type Timestamp } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { useAuth } from "../lib/auth";
import { firestore, functions } from "../lib/firebase";
import { useContent } from "../lib/content";
import { startOAuth } from "../lib/oauth";
import { avatarClass } from "../lib/avatars";
import ProfileCard from "../components/account/ProfileCard";
import SignInMethods from "../components/account/SignInMethods";
import AvailabilityCard from "../components/account/AvailabilityCard";
import type { Availability } from "../lib/availability";
import AccountCard from "../components/account/AccountCard";
import CharacterCard from "../components/account/CharacterCard";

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
  const navigate = useNavigate();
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
  const twitch = member?.twitch as { login?: string } | undefined;
  const providerIds = user.providerData.map((p) => p.providerId);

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
              {photoURL ? (
                <img src={photoURL} alt="" className={avatarClass(photoURL)} />
              ) : (
                <span className="avatar-initial">{initial}</span>
              )}
            </span>
            <div>
              <h1>{name || "Your profile"}</h1>
              <p className="account-note">
                {role ? <span className={`badge ${role === "officer" || role === "admin" ? "open" : ""}`}>{role}</span> : null}{" "}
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

        {/* Left is you: who you are and the account itself. Right is what you
            brought with you: characters first, then the identities they arrived
            through. */}
        <div className="account-grid">
          <div className="account-col">
            <ProfileCard
              uid={user.uid}
              displayName={name}
              photoURL={photoURL}
            />
            <AccountCard
              joinedAt={member?.joinedAt as Timestamp | undefined}
              username={member?.username as string | undefined}
              onDeleted={() => {
                // The auth user is already gone server-side; this just clears
                // the local session so the app does not sit on a dead token.
                void signOut().finally(() => navigate("/", { replace: true }));
              }}
            />
          </div>

          <div className="account-col">
            {/* First thing in the right column: characters are what a member
                comes here to look at, and they were sitting under everything
                else. */}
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
                  No characters yet. Forever's profile API hasn't been confirmed, so imports are switched off until
                  it is.
                </p>
              )}
            </section>

            <CharacterCard uid={user.uid} member={member} />

            <SignInMethods
              user={user}
              methods={{
                hasPassword: providerIds.includes("password"),
                hasGoogle: providerIds.includes("google.com"),
                hasDiscord: Boolean(discord?.username),
                hasBattlenet: Boolean(battlenet?.battletag),
                hasTwitch: Boolean(twitch?.login),
              }}
              battletag={battlenet?.battletag}
              discordName={discord?.username}
              twitchName={twitch?.login}
              username={member?.username as string | undefined}
            />
          </div>
        </div>

        {/* Outside the columns on purpose. The editor lays the week out across
            seven columns, which needs the full width — and when it lived in a
            column, opening it dragged every other card into a new shape. Down
            here it can grow without moving anything above it. */}
        <AvailabilityCard
          uid={user.uid}
          utcOffset={member?.utcOffset as number | undefined}
          availability={member?.availability as Availability | undefined}
        />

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
                        <td className="account-fine">{r.sample.join(", ") || "None"}</td>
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
