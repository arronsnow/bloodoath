import { useContent } from "./content";

/**
 * The prototype only opened the invite in a new tab once a real URL was set,
 * and left it inert while it was still the "#" placeholder. Reads live content
 * so an officer changing the invite takes effect without a rebuild.
 */
export function useDiscordLink() {
  const { site } = useContent();
  const href = site.discordUrl;
  return href !== "#" ? { href, target: "_blank", rel: "noopener" } : { href };
}
