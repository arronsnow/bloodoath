import ApplyWizard from "./ApplyWizard";
import { useContent } from "../../lib/content";

function Check() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Join() {
  const { join } = useContent();
  return (
    <section id="join" style={{ paddingTop: 0 }}>
      <div className="wrap join">
        <div className="join-copy">
          <h2>{join.heading}</h2>
          <p style={{ color: "var(--muted)", fontSize: 18, margin: "20px 0 0", maxWidth: "30em" }}>{join.intro}</p>
          <ul className="perks">
            {join.perks.map((p) => (
              <li key={p.title}>
                <Check />
                <span>
                  <strong>{p.title}</strong> {p.text}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <ApplyWizard />
      </div>
    </section>
  );
}
