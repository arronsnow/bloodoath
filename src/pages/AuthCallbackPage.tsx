import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { httpsCallable } from "firebase/functions";
import { useAuth } from "../lib/auth";
import { functions } from "../lib/firebase";
import { readCallbackState, redirectUri } from "../lib/oauth";

type ProbeResult = { region: string; results: { namespace: string; characters: number; sample: string[] }[] };
type SyncResult = { status: "ok" | "unavailable"; imported?: number; message?: string };

/**
 * Single landing point for both providers. The provider and what to do next
 * ride along in `state`, so only one redirect URI has to be registered per
 * environment.
 */
export default function AuthCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { completeOAuthSignIn } = useAuth();
  const [error, setError] = useState("");
  const [note, setNote] = useState("Finishing sign-in…");
  const ran = useRef(false);

  useEffect(() => {
    // The code is single-use; StrictMode's double effect would burn it.
    if (ran.current) return;
    ran.current = true;

    (async () => {
      const denied = params.get("error");
      if (denied) {
        setError(params.get("error_description") || "You cancelled that sign-in.");
        return;
      }

      const code = params.get("code");
      if (!code) {
        setError("No authorization code came back.");
        return;
      }

      let state;
      try {
        state = readCallbackState(params.get("state"));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Bad state.");
        return;
      }

      try {
        if (state.mode === "signin") {
          await completeOAuthSignIn(state.provider, code);
          navigate(state.returnTo || "/me", { replace: true });
          return;
        }

        if (state.mode === "link") {
          const label = { discord: "Discord", battlenet: "Battle.net", twitch: "Twitch" }[state.provider];
          setNote(`Linking your ${label} account…`);
          const fn = httpsCallable<{ code: string; redirectUri: string }, unknown>(
            functions(),
            { discord: "linkDiscord", battlenet: "linkBattlenet", twitch: "linkTwitch" }[state.provider],
          );
          await fn({ code, redirectUri: redirectUri() });
          navigate(state.returnTo || "/me", { replace: true });
          return;
        }

        if (state.mode === "sync") {
          setNote("Importing your characters…");
          const fn = httpsCallable<{ code: string; redirectUri: string }, SyncResult>(functions(), "syncCharacters");
          const { data } = await fn({ code, redirectUri: redirectUri() });
          navigate(state.returnTo || "/me", {
            replace: true,
            state: { sync: data },
          });
          return;
        }

        if (state.mode === "probe") {
          setNote("Probing Blizzard profile namespaces…");
          const fn = httpsCallable<{ code: string; redirectUri: string }, ProbeResult>(functions(), "probeNamespaces");
          const { data } = await fn({ code, redirectUri: redirectUri() });
          navigate("/me", { replace: true, state: { probe: data } });
          return;
        }

        setError("Unknown callback mode.");
      } catch (e) {
        setError(e instanceof Error ? e.message : "That didn't work.");
      }
    })();
  }, [params, navigate, completeOAuthSignIn]);

  return (
    <main id="top" className="account">
      <div className="wrap account-panel">
        {error ? (
          <>
            <h1>Sign-in failed</h1>
            <p className="account-note account-warn">{error}</p>
            <a className="btn btn-ghost" href="/login">Try again</a>
          </>
        ) : (
          <>
            <h1>One moment</h1>
            <p className="account-note">{note}</p>
          </>
        )}
      </div>
    </main>
  );
}
