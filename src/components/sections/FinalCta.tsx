import { useEffect, useRef } from "react";
import { reduced } from "../../lib/motion";
import { useDiscordLink } from "../../lib/discord";
import { useContent } from "../../lib/content";

/** The closing clip loads 200px before it scrolls in and plays only on screen. */
export default function FinalCta() {
  const { final, media } = useContent();
  const discordLink = useDiscordLink();
  const videoRef = useRef<HTMLVideoElement>(null);
  const scene = media[final.scene];

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !v.src) {
          v.src = scene.mp4;
          v.load();
        }
        if (reduced) return;
        if (e.isIntersecting) v.play().catch(() => {});
        else v.pause();
      },
      { rootMargin: "200px 0px", threshold: 0 },
    );
    io.observe(v);
    return () => {
      io.disconnect();
      v.pause();
    };
  }, [scene.mp4]);

  return (
    <div className="final">
      <div className="wrap">
        <div className="final-card">
          <div className="final-media" aria-hidden="true">
            <video ref={videoRef} muted loop playsInline preload="none" poster={scene.poster} />
          </div>
          <h2>{final.heading}</h2>
          <p>{final.text}</p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <a className="btn btn-primary btn-lg" href="#join">
              Create an account
            </a>
            <a className="btn btn-ghost btn-lg" {...discordLink}>
              Join the Discord
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
