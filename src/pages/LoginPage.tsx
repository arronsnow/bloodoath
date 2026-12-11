import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { startOAuth, providerConfigured } from "../lib/oauth";
import ProviderIcon from "../components/ui/ProviderIcon";
import { firebaseAuth, firebaseEnabled } from "../lib/firebase";
import { completeLink, isLink, pendingAddress, sendLink } from "../lib/emailLink";

export default function LoginPage() {
  const { user, loading, signInWithGoogle, signInWithEmail, registerWithEmail } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [linkSent, setLinkSent] = useState(false);
  const handled = useRef(false);

  /*
   * Arriving back on a sign-in link. Firebase wants the address again so a
   * forwarded link cannot sign in whoever opens it; we remembered it locally
   * when the link was sent, and ask only when it was opened elsewhere.
   */
  useEffect(() => {
    if (!firebaseEnabled || handled.current) return;
    const auth = firebaseAuth();
    if (!isLink(auth, location.href)) return;
    handled.current = true;

    const address = pendingAddress() ?? window.prompt("Confirm the email this link was sent to");
    if (!address) return setErr("That link needs the email address it was sent to.");

    setBusy(true);
    completeLink(auth, address, location.href)
      .then(() => navigate("/me"))
      .catch((e) => setErr(friendly(e)))
      .finally(() => setBusy(false));
  }, [navigate]);

  if (!firebaseEnabled) {
    return (
      <main id="top" className="account">
        <div className="wrap account-panel">
          <h1>Sign in</h1>
          <p className="account-note">
            Accounts aren't switched on yet. The Firebase project still needs its config in{" "}
            <code>.env.local</code>.
          </p>
        </div>
      </main>
    );
  }

  if (loading) return <main id="top" className="account" />;
  if (user) return <Navigate to="/me" replace />;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") || "").trim();
    const password = String(f.get("password") || "");
    setErr("");

    if (mode === "register") {
      const displayName = String(f.get("displayName") || "").trim();
      const confirm = String(f.get("confirm") || "");
      if (displayName.length < 2) return setErr("Pick a display name of at least 2 characters.");
      // Checked here as well as by the server so the mistake is caught before
      // an account exists with a password the person did not mean to set.
      if (password !== confirm) return setErr("Those passwords don't match.");
      if (password.length < 8) return setErr("Use at least 8 characters for the password.");

      setBusy(true);
      try {
        await registerWithEmail(email, password, displayName);
        navigate("/me");
      } catch (error) {
        setErr(friendly(error));
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      await signInWithEmail(email, password);
      navigate("/me");
    } catch (error) {
      setErr(friendly(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="top" className="account">
      <div className="wrap account-panel">
        <h1>{mode === "register" ? "Create an account" : "Sign in"}</h1>
        <p className="account-note">
          {mode === "register"
            ? "You can link Battle.net, Discord and Twitch afterwards, or just use one of them to sign in."
            : "Use the account you'll play on. Battle.net is the quickest, because it links your characters at the same time."}
        </p>

        <div className="provider-stack">
          <button
            className="btn btn-primary btn-lg provider-btn"
            type="button"
            disabled={!providerConfigured("battlenet")}
            onClick={() => startOAuth("battlenet", "signin")}
          >
            <ProviderIcon provider="battlenet" />
            Continue with Battle.net
          </button>
          <button
            className="btn btn-ghost btn-lg provider-btn"
            type="button"
            disabled={!providerConfigured("discord")}
            onClick={() => startOAuth("discord", "signin")}
          >
            <ProviderIcon provider="discord" />
            Continue with Discord
          </button>
          <button
            className="btn btn-ghost btn-lg provider-btn"
            type="button"
            disabled={!providerConfigured("twitch")}
            onClick={() => startOAuth("twitch", "signin")}
          >
            <ProviderIcon provider="twitch" />
            Continue with Twitch
          </button>
          <button
            className="btn btn-ghost btn-lg provider-btn"
            type="button"
            onClick={() => void signInWithGoogle().then(() => navigate("/me"))}
          >
            <ProviderIcon provider="google" />
            Continue with Google
          </button>
        </div>

        {(["battlenet", "discord", "twitch"] as const).some((p) => !providerConfigured(p)) && (
          <p className="account-note account-warn">
            {(["battlenet", "discord", "twitch"] as const)
              .filter((p) => !providerConfigured(p))
              .map((p) => ({ battlenet: "Battle.net", discord: "Discord", twitch: "Twitch" })[p])
              .join(", ")}{" "}
            need their client IDs in <code>.env.local</code> before those buttons work.
          </p>
        )}

        <div className="account-sep">
          <span>or</span>
        </div>

        <form className="account-form" onSubmit={onSubmit}>
          {mode === "register" && (
            <label className="field full">
              Display name
              <input name="displayName" autoComplete="nickname" required minLength={2} maxLength={40} />
              <span className="account-fine">What the guild sees. Your character names come later.</span>
            </label>
          )}
          <label className="field full">
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label className="field full">
            Password
            <input
              name="password"
              type="password"
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              required
              minLength={8}
            />
          </label>
          {mode === "register" && (
            <label className="field full">
              Confirm password
              <input name="confirm" type="password" autoComplete="new-password" required minLength={8} />
            </label>
          )}
          <span className="err" role="alert">
            {err}
          </span>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? "Working…" : mode === "register" ? "Create account" : "Sign in"}
          </button>
        </form>

        {mode === "signin" && (
          <>
            <div className="account-sep">
              <span>or</span>
            </div>
            <button
              className="btn btn-ghost btn-lg provider-btn"
              type="button"
              disabled={busy}
              onClick={() => {
                const input = document.querySelector<HTMLInputElement>('input[name="email"]');
                const address = input?.value.trim();
                if (!address) {
                  setErr("Enter your email above first.");
                  input?.focus();
                  return;
                }
                setErr("");
                setBusy(true);
                sendLink(firebaseAuth(), address)
                  .then(() => {
                    setLinkSent(true);
                    setNote(`Sign-in link sent to ${address}. It's good for one use.`);
                  })
                  .catch((e) => setErr(friendly(e)))
                  .finally(() => setBusy(false));
              }}
            >
              {linkSent ? "Send another link" : "Email me a sign-in link"}
            </button>
            {note && <p className="account-note">{note}</p>}
            <p className="account-fine">No password needed. We send a one-time link to your address.</p>
          </>
        )}

        <button
          className="account-toggle"
          type="button"
          onClick={() => {
            setMode(mode === "signin" ? "register" : "signin");
            setErr("");
          }}
        >
          {mode === "signin" ? "No account yet? Create one" : "Already have an account? Sign in"}
        </button>
      </div>
    </main>
  );
}

/** Firebase's auth codes are accurate and unreadable. */
function friendly(error: unknown): string {
  const code = (error as { code?: string })?.code ?? "";
  if (code === "auth/email-already-in-use") return "That email already has an account. Try signing in.";
  if (code === "auth/invalid-email") return "That doesn't look like an email address.";
  if (code === "auth/weak-password") return "That password is too weak. Use at least 8 characters.";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password")
    return "Wrong email or password.";
  if (code === "auth/too-many-requests") return "Too many attempts. Wait a minute and try again.";
  return error instanceof Error ? error.message : "That didn't work.";
}
