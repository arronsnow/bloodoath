/**
 * Browser half of the Discord and Battle.net OAuth round trips.
 *
 * Both providers come back to one route, `/auth/callback`, so we only register
 * a single redirect URI per environment. Which provider and what to do on
 * return travel in `state`, whose nonce is checked against sessionStorage to
 * block a forged callback.
 */

export type Provider = "discord" | "battlenet" | "twitch";
export type OAuthMode = "signin" | "link" | "sync" | "probe";

export interface OAuthState {
  provider: Provider;
  mode: OAuthMode;
  nonce: string;
  returnTo: string;
}

const NONCE_KEY = "bo-oauth-nonce";

export const redirectUri = () => `${location.origin}/auth/callback`;

const b64url = {
  encode: (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  decode: (s: string) => atob(s.replace(/-/g, "+").replace(/_/g, "/")),
};

const newNonce = () => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
};

const AUTHORIZE: Record<Provider, string> = {
  discord: "https://discord.com/oauth2/authorize",
  battlenet: "https://oauth.battle.net/authorize",
  twitch: "https://id.twitch.tv/oauth2/authorize",
};

const SCOPES: Record<Provider, string> = {
  discord: "identify",
  // openid gets us the BattleTag; wow.profile is what character import needs.
  battlenet: "openid wow.profile",
  // Helix returns the authenticated user without scopes; this adds the email.
  twitch: "user:read:email",
};

const CLIENT_ID: Record<Provider, string | undefined> = {
  discord: import.meta.env.VITE_DISCORD_CLIENT_ID,
  battlenet: import.meta.env.VITE_BATTLENET_CLIENT_ID,
  twitch: import.meta.env.VITE_TWITCH_CLIENT_ID,
};

export const providerConfigured = (p: Provider) => Boolean(CLIENT_ID[p]);

/** Send the browser to the provider. Never returns. */
export function startOAuth(provider: Provider, mode: OAuthMode = "signin", returnTo = "/me") {
  const clientId = CLIENT_ID[provider];
  if (!clientId) throw new Error(`${provider} client id is not configured.`);

  const nonce = newNonce();
  sessionStorage.setItem(NONCE_KEY, nonce);

  const state: OAuthState = { provider, mode, nonce, returnTo };
  const url = new URL(AUTHORIZE[provider]);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPES[provider]);
  url.searchParams.set("state", b64url.encode(JSON.stringify(state)));
  // Blizzard tokens are not refreshable, so a sync re-runs this flow. Without
  // prompt=none the user would see a consent screen every single time.
  if (mode === "sync" || mode === "link") url.searchParams.set("prompt", "login");

  location.assign(url.toString());
}

/** Parse and verify the state we get back. Throws if it was not ours. */
export function readCallbackState(raw: string | null): OAuthState {
  if (!raw) throw new Error("Missing state.");

  let parsed: OAuthState;
  try {
    parsed = JSON.parse(b64url.decode(raw)) as OAuthState;
  } catch {
    throw new Error("Malformed state.");
  }

  const expected = sessionStorage.getItem(NONCE_KEY);
  sessionStorage.removeItem(NONCE_KEY);
  if (!expected || expected !== parsed.nonce) throw new Error("State did not match this browser session.");

  return parsed;
}
