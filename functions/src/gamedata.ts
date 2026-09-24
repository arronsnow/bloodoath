import { BATTLENET, type Region } from "./config.js";

/**
 * Game Data API access, which unlike the Profile API needs no user.
 *
 * This is what lets us watch for a Forever namespace on a schedule: profile
 * data is user-scoped and needs somebody to sit through an OAuth round trip,
 * but the realm index is public game data behind a client-credentials token.
 * The day Blizzard stands a Forever flavour up, its realm index starts
 * answering.
 */

let cached: { token: string; expiresAt: number } | null = null;

export async function clientToken(clientId: string, clientSecret: string): Promise<string> {
  // Blizzard client-credentials tokens last 24h. Reuse within an instance.
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const res = await fetch(BATTLENET.tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64"),
    },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
  });

  if (!res.ok) throw new Error(`client credentials failed: ${res.status}`);

  const data = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return cached.token;
}

export interface RealmProbe {
  namespace: string;
  exists: boolean;
  realms: number;
  sample: string[];
}

/**
 * Does this dynamic namespace have a realm index? A 404 means the flavour does
 * not exist yet, which is the expected answer for Forever until it ships.
 */
export async function realmIndex(
  token: string,
  namespace: string,
  region: Region,
): Promise<RealmProbe> {
  const url = `${BATTLENET.apiHost(region)}/data/wow/realm/index?namespace=${namespace}-${region}&locale=en_US`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });

  if (!res.ok) return { namespace: `${namespace}-${region}`, exists: false, realms: 0, sample: [] };

  const data = (await res.json()) as { realms?: { name?: string | Record<string, string>; slug?: string }[] };
  const realms = data.realms ?? [];
  return {
    namespace: `${namespace}-${region}`,
    exists: realms.length > 0,
    realms: realms.length,
    sample: realms
      .slice(0, 8)
      .map((r) => (typeof r.name === "string" ? r.name : (r.name?.en_US ?? r.slug ?? "?"))),
  };
}

/**
 * Dynamic-namespace candidates for Forever, plus two known-good ones. The
 * controls matter: if `dynamic-classic` and `dynamic` also come back empty the
 * credentials or the API are broken, and a negative result on the Forever
 * candidates means nothing.
 */
export const DYNAMIC_CANDIDATES = [
  "dynamic-forever",
  "dynamic-classic-forever",
  "dynamic-classic2x",
  "dynamic-classic",
  "dynamic",
];

export const FOREVER_CANDIDATES = new Set(["dynamic-forever", "dynamic-classic-forever", "dynamic-classic2x"]);
