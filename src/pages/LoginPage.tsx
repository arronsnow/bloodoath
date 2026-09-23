import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { firebaseEnabled } from "../lib/firebase";
import { startOAuth, providerConfigured } from "../lib/oauth";

export default function LoginPage() {
  const { user, loading, signInWithGoogle, signInWithEmail, registerWithEmail } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (!firebaseEnabled) {
    return (
      <main id="top" className="account">
        <div className="wrap account-panel">
          <h1>Sign in</h1>
          <p className="account-note">
            Accounts aren't switched on yet — the Firebase project still needs its config in{" "}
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
    setBusy(true);
    try {
      if (mode === "register") await registerWithEmail(email, password);
      else await signInWithEmail(email, password);
      navigate("/me");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="top" className="account">
      <div className="wrap account-panel">
        <h1>Sign in</h1>
        <p className="account-note">Use the account you'll play on. Battle.net is the quickest — it links your characters at the same time.</p>

        <div className="provider-stack">
          <button
            className="btn btn-primary btn-lg"
            type="button"
            disabled={!providerConfigured("battlenet")}
            onClick={() => startOAuth("battlenet", "signin")}
          >
            Continue with Battle.net
          </button>
          <button
            className="btn btn-ghost btn-lg"
            type="button"
            disabled={!providerConfigured("discord")}
            onClick={() => startOAuth("discord", "signin")}
          >
            Continue with Discord
          </button>
          <button className="btn btn-ghost btn-lg" type="button" onClick={() => void signInWithGoogle().then(() => navigate("/me"))}>
            Continue with Google
          </button>
        </div>

        {(!providerConfigured("battlenet") || !providerConfigured("discord")) && (
          <p className="account-note account-warn">
            Battle.net and Discord need their client IDs in <code>.env.local</code> before those buttons work.
          </p>
        )}

        <div className="account-sep"><span>or</span></div>

        <form className="account-form" onSubmit={onSubmit}>
          <label className="field full">
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label className="field full">
            Password
            <input name="password" type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} required minLength={8} />
          </label>
          <span className="err" role="alert">{err}</span>
          <button className="btn btn-primary" type="submit" disabled={busy}>
            {mode === "register" ? "Create account" : "Sign in"}
          </button>
        </form>

        <button className="account-toggle" type="button" onClick={() => { setMode(mode === "signin" ? "register" : "signin"); setErr(""); }}>
          {mode === "signin" ? "No account yet? Create one" : "Already have an account? Sign in"}
        </button>
      </div>
    </main>
  );
}
