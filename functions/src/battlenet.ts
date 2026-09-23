import { getJson } from "./oauth.js";
import { BATTLENET, type Region } from "./config.js";

export interface BattlenetUserInfo {
  /** Stable numeric account id, as a string. */
  sub: string;
  id: number;
  battletag: string;
}

export interface WowCharacter {
  id: number;
  name: string;
  level: number;
  realm: { id: number; slug: string; name: string | Record<string, string> };
  playable_class: { id: number; name: string | Record<string, string> };
  playable_race: { id: number; name: string | Record<string, string> };
  faction: { type: string; name: string | Record<string, string> };
  gender?: { type: string };
}

interface AccountProfileSummary {
  id: number;
  wow_accounts?: { id: number; characters?: WowCharacter[] }[];
}

export const userInfo = (accessToken: string) =>
  getJson<BattlenetUserInfo>(BATTLENET.userInfoUrl, accessToken);

/**
 * Account Profile Summary for one namespace.
 *
 * Returns null rather than throwing when the namespace does not exist or the
 * account has nothing on that flavour — a 404 here is an expected answer while
 * we are still probing for Forever, not a failure.
 */
export async function accountCharacters(
  accessToken: string,
  region: Region,
  namespace: string,
): Promise<WowCharacter[] | null> {
  const url = `${BATTLENET.apiHost(region)}/profile/user/wow?namespace=${namespace}-${region}&locale=en_US`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });

  if (res.status === 404 || res.status === 403) return null;
  if (!res.ok) {
    console.warn("account profile failed", namespace, region, res.status);
    return null;
  }

  const data = (await res.json()) as AccountProfileSummary;
  return (data.wow_accounts ?? []).flatMap((a) => a.characters ?? []);
}

/** Blizzard returns either a plain string or a locale map depending on flavour. */
export const localised = (v: string | Record<string, string> | undefined): string =>
  typeof v === "string" ? v : (v?.en_US ?? "");

export interface StoredCharacter {
  blizzardId: number;
  name: string;
  realm: string;
  realmSlug: string;
  level: number;
  class: string;
  race: string;
  faction: string;
  region: Region;
  namespace: string;
  syncedAt: FirebaseFirestore.FieldValue;
}

export const toStored = (
  c: WowCharacter,
  region: Region,
  namespace: string,
  syncedAt: FirebaseFirestore.FieldValue,
): StoredCharacter => ({
  blizzardId: c.id,
  name: c.name,
  realm: localised(c.realm?.name),
  realmSlug: c.realm?.slug ?? "",
  level: c.level,
  class: localised(c.playable_class?.name),
  race: localised(c.playable_race?.name),
  faction: localised(c.faction?.name),
  region,
  namespace,
  syncedAt,
});
