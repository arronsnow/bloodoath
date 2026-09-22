import { useCallback, useEffect, useRef } from "react";
import { reduced } from "../../lib/motion";
import { guild } from "../../types/guild";

/**
 * Hero scenes: rotate between the gameplay clips.
 *
 * Ported from the prototype's IIFE and kept imperative — the progress bars
 * restart by removing/re-adding the `on` class with a forced reflow, which
 * React's class diffing would not reproduce. Only the current and next clip
 * ever get a src, and everything stops while the hero is offscreen.
 *
 * `.hero-media` and `.scene-dots` live under different parents in the markup,
 * so the caller renders them in place and wires them up with these refs.
 */
export function useHeroScenes() {
  const mediaRef = useRef<HTMLDivElement>(null);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const dots = useRef<(HTMLButtonElement | null)[]>([]);

  const registerVideo = useCallback(
    (i: number) => (el: HTMLVideoElement | null) => {
      videos.current[i] = el;
    },
    [],
  );
  const registerDot = useCallback(
    (i: number) => (el: HTMLButtonElement | null) => {
      dots.current[i] = el;
    },
    [],
  );

  useEffect(() => {
    const { sceneOrder, sceneSeconds, media } = guild;
    const vids = videos.current.filter((v): v is HTMLVideoElement => !!v);
    const bars = dots.current.filter((d): d is HTMLButtonElement => !!d);
    const container = mediaRef.current;
    if (vids.length !== sceneOrder.length || !container) return;

    let cur = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let warm: ReturnType<typeof setTimeout> | undefined;
    let pausePrev: ReturnType<typeof setTimeout> | undefined;
    let visible = true;

    const load = (k: number) => {
      const v = vids[k];
      if (!v.src) {
        v.src = media[sceneOrder[k]].mp4;
        v.loop = true;
        v.load();
      }
      return v;
    };

    load(0);

    if (reduced) {
      const onLoaded = () => {
        vids[0].currentTime = 1;
      };
      vids[0].addEventListener("loadeddata", onLoaded, { once: true });
      bars.forEach((d) => (d.hidden = true));
      return () => vids[0].removeEventListener("loadeddata", onLoaded);
    }

    document.documentElement.style.setProperty("--dur", sceneSeconds + "s");

    function markDots() {
      bars.forEach((d, k) => {
        d.classList.remove("on", "past");
        void d.offsetWidth;
        if (k < cur) d.classList.add("past");
        if (k === cur) d.classList.add("on");
      });
    }

    function show(k: number) {
      if (k === cur) return;
      const prev = vids[cur];
      const next = load(k);
      next.currentTime = 0;
      next.play().catch(() => {});
      vids.forEach((v) => v.classList.toggle("on", v === next));
      cur = k;
      markDots();
      clearTimeout(pausePrev);
      pausePrev = setTimeout(() => {
        if (prev !== vids[cur]) prev.pause();
      }, 2000);
      schedule();
    }

    function schedule() {
      clearTimeout(timer);
      if (!visible) return;
      timer = setTimeout(() => show((cur + 1) % vids.length), sceneSeconds * 1000);
      // warm up the next clip a few seconds early
      clearTimeout(warm);
      warm = setTimeout(() => load((cur + 1) % vids.length), 3000);
    }

    const onDot = bars.map((d, k) => {
      const handler = () => show(k);
      d.addEventListener("click", handler);
      return handler;
    });

    vids[0].play().catch(() => {});
    markDots();
    schedule();

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) {
        vids[cur].play().catch(() => {});
        markDots();
        schedule();
      } else {
        clearTimeout(timer);
        vids[cur].pause();
      }
    });
    io.observe(container);

    return () => {
      clearTimeout(timer);
      clearTimeout(warm);
      clearTimeout(pausePrev);
      io.disconnect();
      bars.forEach((d, k) => d.removeEventListener("click", onDot[k]));
      vids.forEach((v) => v.pause());
      document.documentElement.style.removeProperty("--dur");
    };
  }, []);

  return { mediaRef, registerVideo, registerDot, dotsHidden: reduced };
}
