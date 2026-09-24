import { useContent } from "../../lib/content";

export default function Faq() {
  const { faqSection, faq } = useContent();
  return (
    <section id="faq" style={{ paddingTop: 0 }}>
      <div className="wrap">
        <div className="sec-head">
          <h2>{faqSection.heading}</h2>
          <p>{faqSection.intro}</p>
        </div>
        <div className="faq">
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
