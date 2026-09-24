import { useEffect, useRef, useState } from "react";
import { useContent } from "../../lib/content";

export default function Roadmap() {
  const { roadmapSection, roadmap } = useContent();
  const timelineRef = useRef<HTMLDivElement>(null);
  const [filled, setFilled] = useState(false);

  const idx = roadmap.findIndex((s) => s.state === "now");
  const pct = idx < 0 ? 0 : ((idx + 0.5) / roadmap.length) * 100;

  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e], o) => {
        if (e.isIntersecting) {
          setFilled(true);
          o.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section id="roadmap" style={{ paddingTop: 0 }}>
      <div className="wrap">
        <div className="sec-head">
          <h2>{roadmapSection.heading}</h2>
          <p>{roadmapSection.intro}</p>
        </div>
        <div className="timeline" ref={timelineRef}>
          <div className="fill" style={{ "--p": filled ? `${pct}%` : "0%" } as React.CSSProperties} />
          {roadmap.map((s) => (
            <div className={"step " + s.state} key={s.title}>
              <span className="node" />
              <div className="when">{s.when}</div>
              <h4>{s.title}</h4>
              <p>{s.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
