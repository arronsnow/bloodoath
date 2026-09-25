import { defineSecret, defineString } from "firebase-functions/params";

/** Set with: firebase functions:secrets:set DISCORD_CLIENT_SECRET */
export const DISCORD_CLIENT_SECRET = defineSecret("DISCORD_CLIENT_SECRET");
export const BATTLENET_CLIENT_SECRET = defineSecret("BATTLENET_CLIENT_SECRET");
export const TWITCH_CLIENT_SECRET = defineSecret("TWITCH_CLIENT_SECRET");

/** Non-secret, set in functions/.env or .env.<project> */
export const DISCORD_CLIENT_ID = defineString("DISCORD_CLIENT_ID");
export const BATTLENET_CLIENT_ID = defineString("BATTLENET_CLIENT_ID");
export const TWITCH_CLIENT_ID = defineString("TWITCH_CLIENT_ID");

/**
 * The one account allowed to claim admin on a fresh project, by verified
 * email. Used exactly once by claimFirstAdmin and then inert.
 */
export const BOOTSTRAP_ADMIN_EMAIL = defineString("BOOTSTRAP_ADMIN_EMAIL", { default: "" });

/** Comma-separated allowlist of redirect URIs we accept codes for. */
export const OAUTH_REDIRECT_URIS = defineString("OAUTH_REDIRECT_URIS", {
  default: "http://localhost:5173/auth/callback,https://bloodoathguild.com/auth/callback",
});

export const allowedRedirects = () =>
  OAUTH_REDIRECT_URIS.value()
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export const DISCORD = {
  tokenUrl: "https://discord.com/api/oauth2/token",
  userUrl: "https://discord.com/api/users/@me",
};

/** Helix needs the Client-Id header alongside the bearer token, unlike the others. */
export const TWITCH = {
  tokenUrl: "https://id.twitch.tv/oauth2/token",
  userUrl: "https://api.twitch.tv/helix/users",
};

/**
 * Battle.net region hosts. OAuth is region-agnostic on oauth.battle.net; the
 * data APIs are not. CN is a separate cluster entirely and is not wired up.
 */
export const BATTLENET = {
  tokenUrl: "https://oauth.battle.net/token",
  userInfoUrl: "https://oauth.battle.net/oauth/userinfo",
  apiHost: (region: string) => `https://${region}.api.blizzard.com`,
};

export type Region = "us" | "eu" | "kr" | "tw";
export const REGIONS: Region[] = ["us", "eu", "kr", "tw"];
export const DEFAULT_REGION: Region = "us";

/**
 * Candidate WoW profile namespaces, newest flavour first.
 *
 * Blizzard scopes profile data per game flavour: retail is `profile-{region}`,
 * Classic Era is `profile-classic1x-{region}`, the Anniversary/progression
 * realms are `profile-classic-{region}`. As of Sep 2026 no namespace for
 * Forever has been confirmed — `probeNamespaces` exists to find out which of
 * these actually returns characters for a real Forever account, and the
 * winner gets written to site/settings.wowNamespace.
 */
export const CANDIDATE_NAMESPACES = [
  "profile-forever",
  "profile-classic-forever",
  "profile-classic2x",
  "profile-classic1x",
  "profile-classic",
  "profile",
];
