/**
 * Brand marks for the sign-in buttons.
 *
 * Inline SVG rather than image files: they inherit currentColor, stay crisp at
 * any size, and cost no extra request. Simplified single-path forms — enough to
 * be recognised at 18px, which is all a button needs.
 */

export type Provider = "battlenet" | "discord" | "google" | "twitch";

export default function ProviderIcon({ provider, size = 18 }: { provider: Provider; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": true as const };

  if (provider === "discord") {
    return (
      <svg {...common} fill="currentColor" className="provider-icon">
        <path d="M20.3 4.4A19.8 19.8 0 0 0 15.4 3l-.3.5c1.6.4 2.9 1 4.1 1.8a13.9 13.9 0 0 0-14.4 0c1.2-.8 2.6-1.5 4.1-1.8L8.6 3a19.8 19.8 0 0 0-4.9 1.4C1.2 8.1.5 11.7.8 15.3a19.9 19.9 0 0 0 6 3l1.2-1.7c-1-.4-1.9-.8-2.7-1.4l.6-.4a14.2 14.2 0 0 0 12.2 0l.6.4c-.8.6-1.7 1-2.7 1.4l1.2 1.7a19.9 19.9 0 0 0 6-3c.4-4.2-.6-7.8-2.9-10.9ZM8.7 13.2c-1.2 0-2.1-1.1-2.1-2.4 0-1.3.9-2.4 2.1-2.4s2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Zm6.6 0c-1.2 0-2.1-1.1-2.1-2.4 0-1.3.9-2.4 2.1-2.4s2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Z" />
      </svg>
    );
  }

  if (provider === "twitch") {
    return (
      <svg {...common} fill="currentColor" className="provider-icon">
        <path d="M4.3 3 3 6.4v12.4h4.3V21h2.4l2.1-2.2h3.5l4.6-4.6V3H4.3Zm14.4 10.5-2.6 2.6h-4.3l-2.1 2.1v-2.1H6.1V4.7h12.6v8.8Z" />
        <path d="M13.5 7.5h1.7v5h-1.7zM9 7.5h1.7v5H9z" />
      </svg>
    );
  }

  if (provider === "google") {
    // Google's brand guidelines require their four colours, not currentColor.
    return (
      <svg {...common} className="provider-icon">
        <path
          fill="#4285F4"
          d="M23 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.2-2 3.4-5 3.4-8.6Z"
        />
        <path
          fill="#34A853"
          d="M12 23.5c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.3 1.1-3.9 1.1-3 0-5.5-2-6.4-4.7H1.8v3A11.5 11.5 0 0 0 12 23.5Z"
        />
        <path fill="#FBBC05" d="M5.6 14.2a6.9 6.9 0 0 1 0-4.4v-3H1.8a11.5 11.5 0 0 0 0 10.4l3.8-3Z" />
        <path
          fill="#EA4335"
          d="M12 5.1c1.7 0 3.2.6 4.4 1.7l3.3-3.3A11.5 11.5 0 0 0 1.8 6.8l3.8 3A6.9 6.9 0 0 1 12 5.1Z"
        />
      </svg>
    );
  }

  // Battle.net's orb, rendered as concentric arcs rather than the exact mark.
  return (
    <svg {...common} fill="none" stroke="currentColor" strokeWidth="1.7" className="provider-icon">
      <circle cx="12" cy="12" r="3.1" fill="currentColor" stroke="none" />
      <path strokeLinecap="round" d="M7.4 6.2A7.6 7.6 0 0 0 5.1 16.1" />
      <path strokeLinecap="round" d="M16.6 17.8A7.6 7.6 0 0 0 18.9 7.9" />
      <path strokeLinecap="round" d="M9.1 19.6a7.6 7.6 0 0 0 9-4.6" />
      <path strokeLinecap="round" d="M14.9 4.4a7.6 7.6 0 0 0-9 4.6" />
    </svg>
  );
}
