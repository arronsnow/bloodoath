import { useToast } from "../../lib/toast";
import { useContent } from "../../lib/content";

export default function News() {
  const { newsSection, news } = useContent();
  const toast = useToast();

  return (
    <section id="news">
      <div className="wrap">
        <div className="sec-head">
          <h2>{newsSection.heading}</h2>
        </div>
        {/*
          * Nothing has been written yet, and three invented headlines that
          * toast "not wired up" when clicked were worse than an honest empty
          * section. The cards come back on their own the moment a real post
          * is added, so this needs no undoing later.
          */}
        {news.length === 0 ? (
          <div className="news-empty">
            <p className="news-empty-title">{newsSection.emptyTitle}</p>
            <p className="news-empty-note">{newsSection.emptyNote}</p>
          </div>
        ) : (
            <div className="news">
              {news.map((n, i) => (
                <a
                  className="post"
                  href="#news"
                  key={n.title}
                  onClick={(e) => {
                    e.preventDefault();
                    toast(newsSection.soonMessage);
                  }}
                >
                  {n.image ? (
                    /* A real cover where there is one. The generated gradient
                       stays as the fallback: most posts will never carry a
                       picture, and an empty grey box reads worse than art. */
                    <div className="art">
                      <img src={n.image} alt="" loading="lazy" className="art-img" />
                    </div>
                  ) : (
                  <div
                    className="art"
                    style={{
                      background: [
                        `radial-gradient(80% 90% at ${30 + i * 25}% 20%, hsl(${n.hue} 80% 45% / .9), transparent 60%)`,
                        `radial-gradient(70% 70% at ${80 - i * 20}% 90%, hsl(${n.hue + 20} 70% 30% / .9), transparent 60%)`,
                        `linear-gradient(135deg, #1a0a0c, #0e0607)`,
                      ].join(","),
                    }}
                  >
                    <svg
                      viewBox="0 0 400 250"
                      preserveAspectRatio="none"
                      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.35 }}
                      aria-hidden="true"
                    >
                      <path
                        d={`M0 ${190 - i * 20} C 100 ${150 + i * 10}, 220 ${230 - i * 15}, 400 ${140 + i * 20} L400 250 L0 250Z`}
                        fill="#0e0607"
                      />
                    </svg>
                  </div>
                )}
                <div className="body">
                  <div className="meta">
                    {n.tag} · {n.date}
                  </div>
                  <h3>{n.title}</h3>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
