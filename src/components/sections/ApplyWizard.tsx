import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useContent } from "../../lib/content";
import { useToast } from "../../lib/toast";
import { startOAuth, providerConfigured } from "../../lib/oauth";
import ProviderIcon from "../ui/ProviderIcon";
import CharacterFields, {
  blankCharacter,
  characterProblem as fieldsProblem,
  fullName,
  type Declared,
} from "../character/CharacterFields";

/**
 * Create an account, and say what you are rolling.
 *
 * This used to be a three-step form that produced a block of text to paste
 * into Discord — nothing was stored and nobody had an account at the end of
 * it. Now it makes the account and records the character with it, so somebody
 * who signs up before launch is already on the roster.
 *
 * The declared character lives on the member document rather than in the
 * characters subcollection. Two reasons: the rules reserve that subcollection
 * for officers and the Battle.net import, and "what I intend to roll" is a
 * different claim from "this character exists", which is what the import
 * writes once Forever's API is confirmed.
 *
 * Firebase is loaded on submit rather than imported at the top, because this
 * sits on the landing page and the SDK would otherwise be in its bundle.
 */

export default function ApplyWizard() {
  const { classes } = useContent();
  const toast = useToast();

  const [step, setStep] = useState(0);
  const [character, setCharacter] = useState<Declared>(blankCharacter);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // Set by Skip: the account still gets made, the character does not.
  const [skipped, setSkipped] = useState(false);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  /*
   * Somebody already signed in should not be asked to make a second account.
   * Checked lazily so a logged-out visitor never pulls in the auth SDK.
   */
  useEffect(() => {
    let live = true;
    void (async () => {
      const { hasPersistedSession } = await import("../../lib/authPresence");
      const maybe = await hasPersistedSession();
      if (!maybe) return live && setSignedIn(false);
      const { firebaseAuth, firebaseEnabled } = await import("../../lib/firebase");
      if (!firebaseEnabled) return live && setSignedIn(false);
      const { onAuthStateChanged } = await import("firebase/auth");
      onAuthStateChanged(firebaseAuth(), (u) => live && setSignedIn(Boolean(u)));
    })();
    return () => {
      live = false;
    };
  }, []);

  const specsRequired = Boolean(classes.find((c) => c.name === character.className)?.specs.length);
  const characterProblem = () => fieldsProblem(character, specsRequired);

  async function saveCharacter(uid: string) {
    const [{ firestore }, { doc, setDoc }] = await Promise.all([
      import("../../lib/firebase"),
      import("firebase/firestore"),
    ]);
    const { newCharacterId, rosterPatch } = await import("../../lib/characters");
    /*
     * The first character is the main, always. Somebody who skips this step
     * gets the same treatment from the profile: whatever they add first
     * becomes the main, and everything after it is an alt.
     */
    const first = {
      ...character,
      firstName: character.firstName.trim(),
      lastName: character.lastName.trim(),
      id: newCharacterId(),
    };
    await setDoc(
      doc(firestore(), "members", uid),
      rosterPatch({ characters: [first], mainId: first.id }),
      { merge: true },
    );
  }

  async function submit() {
    setErr("");
    if (!skipped) {
      const problem = characterProblem();
      if (problem) {
        setStep(0);
        return setErr(problem);
      }
    }

    setBusy(true);
    try {
      const { firebaseAuth, firebaseEnabled, functions } = await import("../../lib/firebase");
      if (!firebaseEnabled) throw new Error("Accounts aren't switched on yet.");
      const auth = firebaseAuth();

      if (!auth.currentUser) {
        if (displayName.trim().length < 2) throw new Error("Pick a display name of at least 2 characters.");
        if (password !== confirm) throw new Error("Those passwords don't match.");
        if (password.length < 8) throw new Error("Use at least 8 characters for the password.");

        const { createUserWithEmailAndPassword, updateProfile } = await import("firebase/auth");
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        // Before the member doc is provisioned, so it is created with the
        // chosen name rather than the email address.
        await updateProfile(cred.user, { displayName: displayName.trim() });
      }

      /*
       * The member document is created by ensureMember on the server — the
       * rules deny clients create on members/{uid} — so it has to exist before
       * the character write, and the provider's own call may not have landed
       * yet. It is idempotent, so calling it here costs nothing.
       */
      const { httpsCallable } = await import("firebase/functions");
      await httpsCallable(functions(), "ensureMember")({});

      if (!skipped) await saveCharacter(auth.currentUser!.uid);

      /*
       * Tell the officers, after the character so the message carries it.
       * Deliberately not awaited: the account exists and the roster is
       * written, so a Discord outage must not turn a finished sign-up into an
       * error on screen. The server stamps the member either way, and the
       * half-hourly sweep re-posts anyone this misses.
       */
      void httpsCallable(functions(), "announceJoin")({}).catch(() => {});

      setDone(true);
      toast(skipped ? "Account created." : "Application sent.");
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="wizard">
        <div className="wstep active result">
          <h3>{skipped ? "Account created." : "Application sent."}</h3>
          <p className="sub">
            {skipped ? (
              <>
                An officer will review it shortly. Your character is still blank, so add it from your profile
                whenever you have decided.
              </>
            ) : (
              <>
                {fullName(character)} the {character.race} {character.className}
                {character.spec ? ` (${character.spec})` : ""} is written down, and an officer will review it
                shortly. You can change any of it from your profile in the meantime.
              </>
            )}
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Link className="btn btn-primary" to="/me">
              Go to your profile
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const onAccountStep = step === 1;

  return (
    <div className="wizard">
      <div className="progress" aria-hidden="true">
        {[0, 1].map((k) => (
          <i className={k <= step ? "on" : ""} key={k} />
        ))}
      </div>

      <fieldset className={step === 0 ? "wstep active" : "wstep"} style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="sr">Your character</legend>
        <h3>Your character</h3>
        <p className="sub">What you're rolling on day one. None of it is binding.</p>

        <CharacterFields value={character} onChange={setCharacter} />
      </fieldset>

      <fieldset className={onAccountStep ? "wstep active" : "wstep"} style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="sr">Your account</legend>
        {signedIn ? (
          <>
            <h3>You're already signed in</h3>
            <p className="sub">Saving will attach this character to the account you're signed in with.</p>
          </>
        ) : (
          <>
            <h3>Your account</h3>
            <p className="sub">So the guild can reach you, and so you can change any of this later.</p>

            <div className="provider-stack">
              {(["battlenet", "discord", "twitch"] as const).map((p) => (
                <button
                  key={p}
                  className="btn btn-ghost provider-btn"
                  type="button"
                  disabled={!providerConfigured(p)}
                  onClick={() => startOAuth(p, "signin", "/me")}
                >
                  <ProviderIcon provider={p} />
                  Continue with {{ battlenet: "Battle.net", discord: "Discord", twitch: "Twitch" }[p]}
                </button>
              ))}
            </div>
            <p className="account-fine">
              Signing in with one of those leaves this page, so save your character from your profile afterwards.
            </p>

            <div className="account-sep">
              <span>or</span>
            </div>

            <div className="fields">
              <label className="field full">
                Display name
                <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} autoComplete="nickname" />
              </label>
              <label className="field full">
                Email
                <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" />
              </label>
              <label className="field">
                Password
                <input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type="password"
                  autoComplete="new-password"
                />
              </label>
              <label className="field">
                Confirm password
                <input
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  type="password"
                  autoComplete="new-password"
                />
              </label>
            </div>
            <p className="account-fine">
              Already have an account? <Link to="/login">Sign in</Link> and come back. Your character saves to it.
            </p>
          </>
        )}
      </fieldset>

      <div className="wnav">
        <button
          className="btn btn-ghost"
          type="button"
          style={{ visibility: step > 0 ? "visible" : "hidden" }}
          onClick={() => {
            setStep(0);
            setSkipped(false);
            setErr("");
          }}
        >
          Back
        </button>
        <span className="err" role="alert">
          {err}
        </span>
        {step === 0 && (
          <button
            className="btn btn-ghost"
            type="button"
            onClick={() => {
              setSkipped(true);
              setErr("");
              setStep(1);
            }}
          >
            Skip
          </button>
        )}
        <button
          className="btn btn-primary"
          type="button"
          disabled={busy}
          onClick={() => {
            if (step === 0) {
              const problem = characterProblem();
              if (problem) return setErr(problem);
              setErr("");
              setSkipped(false);
              return setStep(1);
            }
            void submit();
          }}
        >
          {busy
            ? "Saving…"
            : step === 0
              ? "Continue"
              : skipped
                ? "Create account"
                : signedIn
                  ? "Save character"
                  : "Create account"}
        </button>
      </div>
    </div>
  );
}

/** Firebase's auth codes are accurate and unreadable. */
function friendly(error: unknown): string {
  const code = (error as { code?: string })?.code ?? "";
  if (code === "auth/email-already-in-use") return "That email already has an account. Sign in and come back.";
  if (code === "auth/invalid-email") return "That doesn't look like an email address.";
  if (code === "auth/weak-password") return "That password is too weak. Use at least 8 characters.";
  if (code === "auth/too-many-requests") return "Too many attempts. Wait a minute and try again.";
  return error instanceof Error ? error.message : "That didn't work.";
}
