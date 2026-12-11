import { toDeclared, type Declared } from "../components/character/CharacterFields";

/**
 * A member's declared characters: one main, any number of alts.
 *
 * Stored on the member document as `characters` (an array, each with an id)
 * plus `mainId`. The roster, the public profile and the Discord notice all
 * care about the main and nothing else, so resolving it is done in one place
 * here and mirrored server-side in functions/src/index.ts.
 *
 * The old shape was a single `character` object. That is still read, and
 * promoted to the main the first time a member saves anything, so nobody has
 * to be migrated ahead of time and a half-migrated document still makes
 * sense: `characters` wins when it exists, `character` is the fallback.
 */
export interface Roster {
  characters: (Declared & { id: string })[];
  mainId: string;
}

/** Ids only have to be unique within one member's own list. */
export const newCharacterId = () =>
  `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function toRoster(member: Record<string, unknown> | undefined | null): Roster {
  const raw = Array.isArray(member?.characters) ? (member!.characters as unknown[]) : null;

  if (raw && raw.length) {
    const characters = raw.map((c, i) => ({
      ...toDeclared(c),
      id: typeof (c as { id?: unknown })?.id === "string" ? (c as { id: string }).id : `legacy-${i}`,
    }));
    const stored = typeof member?.mainId === "string" ? (member!.mainId as string) : "";
    // A mainId pointing at a character that has since been deleted would
    // leave the member with no main at all; fall back to the first.
    const mainId = characters.some((c) => c.id === stored) ? stored : characters[0].id;
    return { characters, mainId };
  }

  const legacy = member?.character;
  if (legacy && typeof legacy === "object") {
    const one = { ...toDeclared(legacy), id: "main" };
    if (one.firstName || one.race || one.className) return { characters: [one], mainId: one.id };
  }

  return { characters: [], mainId: "" };
}

export const mainOf = (r: Roster) => r.characters.find((c) => c.id === r.mainId) ?? r.characters[0];

/**
 * What goes back to Firestore. `character` is still written, as a copy of the
 * main, so anything still reading the old field keeps working -- including
 * documents that were never opened again after this change shipped.
 */
export function rosterPatch(r: Roster) {
  const main = mainOf(r);
  return {
    characters: r.characters,
    mainId: r.mainId,
    character: main ? { ...main } : null,
  };
}
