import type { PointerEvent } from "react";
import { useContent } from "../../lib/content";

/** Cursor spotlight: the card's ::before reads --mx / --my. */
function spotlight(e: PointerEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", e.clientX - r.left + "px");
  e.currentTarget.style.setProperty("--my", e.clientY - r.top + "px");
}

export default function Programs() {
  const { programs } = useContent();
  return (
    <section id="programs">
      <div className="wrap">
        <div className="sec-head">
          <h2>{programs.heading}</h2>
          <p>{programs.intro}</p>
        </div>
        <div className="bento">
          {programs.cards.map((c) => (
            <article className={`card ${c.className}`} key={c.id} onPointerMove={spotlight}>
              {/* The game's own mark, watermarked behind the card. It replaced
                  a ring of dots that stood for a 40-player formation, which
                  the card no longer claims a number for. */}
              {c.visual === "forever" && <span className="card-mark" aria-hidden="true" />}
              {c.miniStat && <div className="mini-stat">{c.miniStat}</div>}
              {c.tags && (
                <div className="tag">
                  {c.tags.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
              )}
              <div>
                {c.bigStat && <div className="big-stat">{c.bigStat}</div>}
                <h3>{c.title}</h3>
                <p>{c.text}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
