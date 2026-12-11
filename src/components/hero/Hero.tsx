import MistShader from "./MistShader";
import Countdown from "./Countdown";
import { useHeroScenes } from "./useHeroScenes";
import { useCountdown } from "../../lib/useCountdown";
import { useDiscordLink } from "../../lib/discord";
import { useContent } from "../../lib/content";

export default function Hero() {
  const { site, hero, sceneOrder, media } = useContent();
  const discordLink = useDiscordLink();
  const { mediaRef, registerVideo, registerDot, dotsHidden } = useHeroScenes();
  const countdown = useCountdown(site.launch);

  return (
    <div className="hero">
      <MistShader />

      <div className="hero-media" ref={mediaRef} aria-hidden="true">
        {sceneOrder.map((name, i) => (
          <video
            key={name}
            ref={registerVideo(i)}
            className={i === 0 ? "scene on" : "scene"}
            muted
            playsInline
            preload="none"
            poster={media[name].poster}
          />
        ))}
        <div className="media-rim" />
      </div>

      {/* A canted slab behind the wordmark. The scenes rotate and the shader
          moves, so the mark's contrast changed from one scene to the next;
          this gives it the same footing every time. Translucent on purpose --
          the art carries on underneath rather than being walled off. */}
      <div className="hero-slab" aria-hidden="true" />

      <div className="wrap hero-inner">
        <div className="hero-text">
          {/* Wordmark and pill are one block so the pill can centre on the
              artwork rather than on the wider text column it sits in. */}
          <div className="hero-brand">
            {/* The guild's own wordmark. This replaced a variable-font lockup
                whose letters expanded on load and widened toward the cursor --
                a nice effect, but not the mark the guild actually uses. */}
            <h1 className="lockup">
              <img src="/assets/brand/blood-oath-lockup.webp" alt="Blood Oath" />
            </h1>
            <span className="pill">
              {/* The game's own mark rather than a generic pulse: the pill
                  names Forever, so it may as well wear it. */}
              <span className="forever-mark" aria-hidden="true" />
              <span>{countdown.live ? hero.pillLive : hero.pill}</span>
            </span>
          </div>
          <p className="hero-lede">{hero.lede}</p>
        </div>

        <div className="hero-launch">
          <div className="cta">
            <a className="btn btn-primary btn-lg" href="#join">
              Create an account
            </a>
            <a className="btn btn-ghost btn-lg" {...discordLink}>
              Join the Discord
            </a>
          </div>
          <Countdown value={countdown} />
        </div>

        <div className="scene-dots" id="sceneDots">
          {sceneOrder.map((name, i) => (
            <button
              key={name}
              ref={registerDot(i)}
              className={i === 0 ? "scene-dot on" : "scene-dot"}
              type="button"
              hidden={dotsHidden}
              aria-label={`Show scene ${i + 1}`}
            >
              <i />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
