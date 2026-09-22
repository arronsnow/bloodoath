import { guild } from "../types/guild";

/** The prototype only opened the link in a new tab once a real invite was set. */
export function discordLinkProps() {
  const href = guild.site.discordUrl;
  return href !== "#" ? { href, target: "_blank", rel: "noopener" } : { href };
}

export const hasDiscordInvite = () => guild.site.discordUrl !== "#";
