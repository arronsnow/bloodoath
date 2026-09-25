import type { ClassEntry } from "../types/guild";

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

export const avatarPresets = (classes: ClassEntry[]): AvatarPreset[] => [
  HORDE_AVATAR,
  ...classes.map((c) => ({ key: c.name, src: c.icon, label: c.name })),
];

/**
 * Which fit an avatar URL wants. Shared so the picker and every place that
 * renders the chosen picture agree — otherwise the preview and the real thing
 * crop differently.
 */
export const avatarClass = (src?: string | null) =>
  src === HORDE_AVATAR.src ? "avatar-contain" : undefined;
