/**
 * Usernames: a unique, URL-safe handle, separate from the display name.
 *
 * Display names are free text and can collide — two people called "Grim" is
 * fine. A username is an identifier, so it has to be unique, and uniqueness in
 * Firestore means an index you can transact on: `usernames/{lowercase}` holds
 * the owning uid, and the member doc holds the casing the member chose.
 */

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;

/**
 * Names that must not be claimable, because they would either impersonate the
 * guild's own staff or collide with a route if profiles ever live at /u/<name>.
 */
const RESERVED = new Set([
  "admin",
  "administrator",
  "officer",
  "officers",
  "mod",
  "moderator",
  "staff",
  "gm",
  "guildmaster",
  "bloodoath",
  "blood-oath",
  "guild",
  "support",
  "help",
  "system",
  "root",
  "null",
  "undefined",
  "api",
  "www",
  "me",
  "login",
  "logout",
  "signin",
  "signup",
  "auth",
  "news",
  "apply",
  "recruiting",
  "roadmap",
  "programs",
  "faq",
  "u",
  "user",
  "users",
  "member",
  "members",
  "blizzard",
  "kaivax",
]);

export interface UsernameCheck {
  ok: boolean;
  reason?: string;
  normalised?: string;
}

/**
 * Letters, digits and underscore only. No leading or trailing underscore, and
 * no consecutive ones — those read as padding used to squat on a name that
 * looks like somebody else's.
 */
export function validateUsername(raw: unknown): UsernameCheck {
  if (typeof raw !== "string") return { ok: false, reason: "Enter a username." };
  const name = raw.trim();

  if (name.length < USERNAME_MIN) return { ok: false, reason: `At least ${USERNAME_MIN} characters.` };
  if (name.length > USERNAME_MAX) return { ok: false, reason: `At most ${USERNAME_MAX} characters.` };
  if (!/^[A-Za-z0-9_]+$/.test(name)) return { ok: false, reason: "Letters, numbers and underscores only." };
  if (/^_|_$/.test(name)) return { ok: false, reason: "Can't start or end with an underscore." };
  if (/__/.test(name)) return { ok: false, reason: "No repeated underscores." };

  const normalised = name.toLowerCase();
  if (RESERVED.has(normalised)) return { ok: false, reason: "That name is reserved." };

  return { ok: true, normalised };
}
