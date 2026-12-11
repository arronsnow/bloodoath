import { defineSecret, defineString } from "firebase-functions/params";

/** Set with: firebase functions:secrets:set DISCORD_CLIENT_SECRET */
export const DISCORD_CLIENT_SECRET = defineSecret("DISCORD_CLIENT_SECRET");
export const BATTLENET_CLIENT_SECRET = defineSecret("BATTLENET_CLIENT_SECRET");
export const TWITCH_CLIENT_SECRET = defineSecret("TWITCH_CLIENT_SECRET");
/**
 * The guild bot. Posts request-to-join notices into DISCORD_JOIN_CHANNEL_ID
 * and carries their Approve/Deny buttons.
 *
 * A bot rather than a channel webhook because only an application may attach
 * components to a message. A webhook could post the notice but never the
 * buttons, so keeping one as a fallback bought nothing and cost a second
 * credential that every deploy then validated -- an empty one aborts the
 * whole deploy, which is exactly how it bit us.
 *
 * Set with: firebase functions:secrets:set DISCORD_BOT_TOKEN
 */
export const DISCORD_BOT_TOKEN = defineSecret("DISCORD_BOT_TOKEN");

/**
 * The Discord application's public key, from the Developer Portal. Not a
 * secret -- it is the key interactions are *verified* against, not signed
 * with -- so it is a plain param rather than a Secret Manager entry.
 */
export const DISCORD_PUBLIC_KEY = defineString("DISCORD_PUBLIC_KEY", { default: "" });

/** Non-secret, set in functions/.env or .env.<project> */
export const DISCORD_CLIENT_ID = defineString("DISCORD_CLIENT_ID");
export const BATTLENET_CLIENT_ID = defineString("BATTLENET_CLIENT_ID");
export const TWITCH_CLIENT_ID = defineString("TWITCH_CLIENT_ID");

/**
 * The one account allowed to claim admin on a fresh project, by verified
 * email. Used exactly once by claimFirstAdmin and then inert.
 */
export const BOOTSTRAP_ADMIN_EMAIL = defineString("BOOTSTRAP_ADMIN_EMAIL", { default: "" });

/** Where the site lives, for links in the officer notifications. */
export const SITE_URL = defineString("SITE_URL", { default: "https://honorboundguild.com" });

/** The #request-to-join channel. Used by the bot route only; a webhook URL
    already names its own channel. */
export const DISCORD_JOIN_CHANNEL_ID = defineString("DISCORD_JOIN_CHANNEL_ID", {
  default: "1554987202600108126",
});

/** Comma-separated allowlist of redirect URIs we accept codes for. */
export const OAUTH_REDIRECT_URIS = defineString("OAUTH_REDIRECT_URIS", {
  default: "http://localhost:5173/auth/callback,https://honorboundguild.com/auth/callback,https://bloodoathguild.com/auth/callback",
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
