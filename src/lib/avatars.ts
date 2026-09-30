import type { ClassEntry, GameRace } from "../types/guild";

export interface AvatarPreset {
  key: string;
  src: string;
  label: string;
  /**
   * Letterbox instead of crop. The class icons are square and designed to fill
   * a circle, but the Horde mark is 247×420 — cropping it to a circle shows
   * only a vertical slice through the middle.
   */
  contain?: boolean;
}

export const HORDE_AVATAR: AvatarPreset = {
  key: "horde",
  src: "/assets/brand/horde-symbol.png",
  label: "Horde",
  contain: true,
};

/**
 * The guild's own mark. Letterboxed like the Horde symbol: it is a tall
 * lockup, not a square icon, so cropping it to a circle would cut the B and
 * the O off either end.
 */
export const GUILD_AVATAR: AvatarPreset = {
  key: "blood-oath",
  src: "/assets/brand/blood-oath-mark.webp",
  label: "Blood Oath",
  contain: true,
};

/**
 * The two marks, then the races, then the classes.
 *
 * Races before classes because that is the order a character is made in, and
 * it puts the portraits together rather than interleaving faces with weapons.
 * Keys are prefixed: a race and a class could share a name one day, and two
 * presets with the same key would collide in the grid.
 */
export const avatarPresets = (classes: ClassEntry[], races: GameRace[] = []): AvatarPreset[] => [
  GUILD_AVATAR,
  HORDE_AVATAR,
  ...races.flatMap((r) =>
    (["male", "female"] as const).map((g) => ({
      key: `race-${r.name}-${g}`,
      src: r.icons[g],
      label: r.name,
    })),
  ),
  ...classes.map((c) => ({ key: `class-${c.name}`, src: c.icon, label: c.name })),
  // Specs last: there are 28 of them, and somebody scanning for their class
  // should not have to wade through every spec of every other one first. The
  // label carries the class because "Holy" alone belongs to two of them.
  ...classes.flatMap((c) =>
    c.specs.map((s) => ({ key: `spec-${c.name}-${s.name}`, src: s.icon, label: `${c.name} ${s.name}` })),
  ),
];

/**
 * Which fit an avatar URL wants. Shared so the picker and every place that
 * renders the chosen picture agree — otherwise the preview and the real thing
 * crop differently.
 */
const LETTERBOXED = new Set([HORDE_AVATAR.src, GUILD_AVATAR.src]);

export const avatarClass = (src?: string | null) =>
  src && LETTERBOXED.has(src) ? "avatar-contain" : undefined;
