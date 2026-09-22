import { useEffect, useRef } from "react";
import { reduced } from "../../lib/motion";

const WORDS = ["Blood", "Oath"];

const CONDENSED = '"wdth" 50,"wght" 300';
const NORMAL = '"wdth" 100,"wght" 900';

/**
 * The wordmark's letters expand from condensed on load and widen toward the
 * cursor (up to wdth 130 within 420px). Ported from the prototype's IIFE; the
 * per-character styles stay imperative so pointermove never re-renders React.
 */
export default function Wordmark() {
  const rootRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const chars = [...root.querySelectorAll<HTMLSpanElement>(".ch")];

    // entrance: letters expand from condensed
    const timers = chars.map((c, i) =>
      setTimeout(() => {
        c.style.fontVariationSettings = NORMAL;
      }, reduced ? 0 : 150 + i * 60),
    );

    if (reduced || matchMedia("(hover: none)").matches) {
      return () => timers.forEach(clearTimeout);
    }

    let raf = 0;
    const onPointerMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        chars.forEach((c) => {
          const r = c.getBoundingClientRect();
          const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
          const k = Math.max(0, 1 - d / 420);
          c.style.fontVariationSettings = `"wdth" ${Math.round(100 + k * 30)},"wght" 900`;
        });
      });
    };
    addEventListener("pointermove", onPointerMove, { passive: true });

    return () => {
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", onPointerMove);
    };
  }, []);

  return (
    <h1 className="wordmark" id="wordmark" ref={rootRef} aria-label={WORDS.join(" ")}>
      {WORDS.map((word) => (
        <span className="word" aria-hidden="true" key={word}>
          {[...word].map((ch, i) => (
            <span className="ch" key={`${word}-${i}`} style={{ fontVariationSettings: CONDENSED }}>
              {ch}
            </span>
          ))}
        </span>
      ))}
    </h1>
  );
}
