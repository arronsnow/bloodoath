import { useState, type ReactNode } from "react";
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  unlink,
  updatePassword,
  verifyBeforeUpdateEmail,
  type User,
} from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { firebaseAuth, functions } from "../../lib/firebase";
import { startOAuth, providerConfigured } from "../../lib/oauth";
import ProviderIcon from "../ui/ProviderIcon";
import UsernameRow from "./UsernameRow";

/**
 * Every way into this account, in one place.
 *
 * Firebase providers (google.com, password) are real credentials. Discord and
 * Battle.net are custom-token identities — our function mints a Firebase token
 * from them — so they count as ways in too, but they live on the member doc
 * rather than on the auth user.
 *
 * The invariant across all four: an account can never be left with nothing.
 * Enforced here for a decent message, and again on the server, because this
 * count is only as good as the snapshot it rendered from.
 */

export interface MethodState {
  hasPassword: boolean;
  hasGoogle: boolean;
  hasDiscord: boolean;
  hasBattlenet: boolean;
  hasTwitch: boolean;
}

export const countMethods = (m: MethodState) => Object.values(m).filter(Boolean).length;

/** Firebase demands a fresh session before changing credentials. */
const isStale = (e: unknown) => (e as { code?: string })?.code === "auth/requires-recent-login";

function Row({
  icon,
  name,
  detail,
  children,
}: {
  icon: ReactNode;
  name: string;
  detail: string;
  children?: ReactNode;
}) {
  return (
    <div className="link-row">
      <span className="link-brand">{icon}</span>
      <div className="link-text">
        <strong>{name}</strong>
        <span className="account-fine">{detail}</span>
      </div>
      <div className="link-actions">{children}</div>
    </div>
  );
}

export default function SignInMethods({
  user,
  methods,
  battletag,
  discordName,
  twitchName,
  username,
}: {
  user: User;
  methods: MethodState;
  battletag?: string;
  discordName?: string;
  twitchName?: string;
  username?: string;
}) {
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [email, setEmail] = useState(user.email ?? "");
  const [mailOpen, setMailOpen] = useState(false);
  const [newMail, setNewMail] = useState(user.email ?? "");

  const total = countMethods(methods);
  const last = total <= 1;
  const signedInWith = (p: string) => user.uid.startsWith(`${p}:`);

  const report = (m: string, bad = false) => {
    setMsg(m);
    setErr(bad);
  };

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    report("");
    try {
      await fn();
      report(ok);
    } catch (e) {
      report(
        isStale(e)
          ? "For security, sign out and back in before changing how you sign in."
          : e instanceof Error
            ? e.message
            : "That didn't work.",
        true,
      );
    } finally {
      setBusy(false);
    }
  };

  async function savePassword() {
    if (pw.length < 8) return report("Use at least 8 characters.", true);
    if (pw !== pw2) return report("Those passwords don't match.", true);

    await run(async () => {
      const auth = firebaseAuth();
      if (methods.hasPassword) {
        await updatePassword(auth.currentUser!, pw);
      } else {
        // Works on any account, including Discord and Battle.net sign-ins that
        // have no Firebase credential at all — this is what gives them a way
        // back in if they ever lose the provider they signed up with.
        const addr = email.trim();
        if (!addr) throw new Error("Enter an email address.");
        await linkWithCredential(auth.currentUser!, EmailAuthProvider.credential(addr, pw));
      }
      setPw("");
      setPw2("");
      setPwOpen(false);
    }, methods.hasPassword ? "Password changed." : "Password set. You can now sign in with email.");
  }

  const unlinkRemote = (provider: "discord" | "battlenet" | "twitch") =>
    run(async () => {
      await httpsCallable(functions(), "unlinkProvider")({ provider });
    }, `${{ discord: "Discord", battlenet: "Battle.net", twitch: "Twitch" }[provider]} unlinked.`);

  return (
    <section className="account-card linked">
      <h2>Signing in</h2>
      <p className="account-note">
        {total === 1
          ? "You have one way into this account. Adding a second means losing one doesn't lock you out."
          : `You have ${total} ways into this account.`}
      </p>

      <UsernameRow uid={user.uid} username={username} />

      <Row
        icon={<span className="pw-glyph">✉</span>}
        name="Email"
        detail={
          user.email
            ? user.emailVerified
              ? `${user.email} (verified)`
              : `${user.email} (not verified yet)`
            : "Not set. Needed for password sign-in and account recovery."
        }
      >
        {user.email ? (
          <>
            <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setMailOpen((o) => !o)}>
              Change
            </button>
            {!user.emailVerified && (
              <button
                className="btn btn-ghost"
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(
                    () => sendEmailVerification(firebaseAuth().currentUser!),
                    `Verification sent to ${user.email}.`,
                  )
                }
              >
                Verify
              </button>
            )}
          </>
        ) : (
          <button
            className="btn btn-ghost"
            type="button"
            disabled={busy}
            onClick={() => setPwOpen(true)}
          >
            Set an email
          </button>
        )}
      </Row>

      {mailOpen && (
        <div className="pw-form">
          <label className="field full">
            New email
            <input type="email" value={newMail} onChange={(e) => setNewMail(e.target.value)} autoComplete="email" />
            <span className="account-fine">
              We send a link to the new address first. The change only applies once you click it, so a typo can't
              lock you out.
            </span>
          </label>
          <button
            className="btn btn-primary"
            type="button"
            disabled={busy || !newMail.trim() || newMail.trim() === user.email}
            onClick={() =>
              void run(async () => {
                // verifyBeforeUpdateEmail rather than updateEmail: the latter is
                // rejected outright on projects with email enumeration
                // protection on, which is the default for new ones.
                await verifyBeforeUpdateEmail(firebaseAuth().currentUser!, newMail.trim());
                setMailOpen(false);
              }, `Confirmation sent to ${newMail.trim()}. Click the link to finish the change.`)
            }
          >
            {busy ? "Sending…" : "Send confirmation"}
          </button>
        </div>
      )}

      <Row
        icon={<span className="pw-glyph">••</span>}
        name="Password"
        detail={methods.hasPassword ? `Email sign-in as ${user.email}` : "Not set. There is no way to recover this account by email."}
      >
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => setPwOpen((o) => !o)}>
          {methods.hasPassword ? "Change" : "Add a password"}
        </button>
        {methods.hasPassword && user.email && (
          <button
            className="btn btn-ghost"
            type="button"
            disabled={busy}
            onClick={() =>
              void run(
                () => sendPasswordResetEmail(firebaseAuth(), user.email!),
                `Reset link sent to ${user.email}.`,
              )
            }
          >
            Email a reset link
          </button>
        )}
      </Row>

      {pwOpen && (
        <div className="pw-form">
          {!methods.hasPassword && (
            <label className="field full">
              Email
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            </label>
          )}
          <label className="field full">
            {methods.hasPassword ? "New password" : "Password"}
            <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
          </label>
          <label className="field full">
            Confirm password
            <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
          </label>
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void savePassword()}>
            {busy ? "Saving…" : methods.hasPassword ? "Change password" : "Set password"}
          </button>
        </div>
      )}

      <Row
        icon={<ProviderIcon provider="google" size={20} />}
        name="Google"
        detail={methods.hasGoogle ? (user.email ?? "Linked") : "Not linked"}
      >
        {methods.hasGoogle ? (
          <button
            className="btn btn-ghost"
            type="button"
            disabled={busy || last}
            title={last ? "This is your only way to sign in." : undefined}
            onClick={() => void run(async () => void (await unlink(firebaseAuth().currentUser!, "google.com")), "Google unlinked.")}
          >
            Unlink
          </button>
        ) : (
          <button
            className="btn btn-ghost"
            type="button"
            disabled={busy}
            onClick={() =>
              void run(
                async () => void (await linkWithPopup(firebaseAuth().currentUser!, new GoogleAuthProvider())),
                "Google linked.",
              )
            }
          >
            Link
          </button>
        )}
      </Row>

      <Row
        icon={<span className="link-brand-inner bnet"><ProviderIcon provider="battlenet" size={20} /></span>}
        name="Battle.net"
        detail={battletag ?? "Not linked. Needed to import characters."}
      >
        {battletag ? (
          <>
            <button className="btn btn-primary" type="button" onClick={() => startOAuth("battlenet", "sync", "/me")}>
              Sync characters
            </button>
            {!signedInWith("battlenet") && (
              <button
                className="btn btn-ghost"
                type="button"
                disabled={busy || last}
                title={last ? "This is your only way to sign in." : undefined}
                onClick={() => {
                  if (confirm("Unlink Battle.net? Imported characters will be removed too.")) {
                    void unlinkRemote("battlenet");
                  }
                }}
              >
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
      </Row>

      <Row
        icon={<span className="link-brand-inner discord"><ProviderIcon provider="discord" size={20} /></span>}
        name="Discord"
        detail={discordName ?? "Not linked. This is how officers find you in the server."}
      >
        {discordName ? (
          !signedInWith("discord") && (
            <button
              className="btn btn-ghost"
              type="button"
              disabled={busy || last}
              title={last ? "This is your only way to sign in." : undefined}
              onClick={() => {
                if (confirm("Unlink Discord?")) void unlinkRemote("discord");
              }}
            >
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
      </Row>


      <Row
        icon={<span className="link-brand-inner twitch"><ProviderIcon provider="twitch" size={20} /></span>}
        name="Twitch"
        detail={twitchName ?? "Not linked"}
      >
        {twitchName ? (
          !signedInWith("twitch") && (
            <button
              className="btn btn-ghost"
              type="button"
              disabled={busy || last}
              title={last ? "This is your only way to sign in." : undefined}
              onClick={() => {
                if (confirm("Unlink Twitch?")) void unlinkRemote("twitch");
              }}
            >
              Unlink
            </button>
          )
        ) : (
          <button
            className="btn btn-ghost"
            type="button"
            disabled={!providerConfigured("twitch")}
            onClick={() => startOAuth("twitch", "link", "/me")}
          >
            Link
          </button>
        )}
      </Row>

      {(signedInWith("discord") || signedInWith("battlenet")) && !methods.hasPassword && !methods.hasGoogle && (
        <p className="account-note account-warn">
          {signedInWith("discord") ? "Discord" : "Battle.net"} is the only thing holding this account. Add a
          password so you can still get in if you ever lose access to it.
        </p>
      )}

      {msg && <p className={err ? "account-note account-warn" : "account-note"}>{msg}</p>}
    </section>
  );
}
