import { useEffect, useState } from "react";

export interface BluePost {
  id: string;
  title: string;
  author: string;
  excerpt: string;
  url: string;
  createdAt: string;
  image?: string;
  kind?: "video" | "post";
}

const fmt = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

/**
 * Art for the posts that have none of their own.
 *
 * Most blue posts are plain text — a forum announcement is not an article with
 * a hero image — so without this, two cards in a row of three would be empty
 * rectangles. Picked from the post id rather than at random so a card does not
 * change picture every time the page is rendered.
 */
const FALLBACKS = [
  "/assets/video/orgrimmar.jpg",
  "/assets/video/azeroth.jpg",
  "/assets/video/cliffs.jpg",
  "/assets/video/tower.jpg",
];

const hashOf = (id: string) => {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return hash;
};

const fallbackFor = (id: string) => FALLBACKS[hashOf(id) % FALLBACKS.length];

/**
 * One picture each, across the row.
 *
 * Hashing the id alone is stable but collides: three cards drew two pictures,
 * and two identical stills side by side look like a bug rather than a choice.
 * Posts that carry their own image are left alone and do not consume one.
 */
const fallbacksFor = (posts: BluePost[]) => {
  const used = new Set<string>();
  const chosen = new Map<string, string>();
  for (const p of posts) {
    if (p.image) continue;
    const start = hashOf(p.id) % FALLBACKS.length;
    let pick = FALLBACKS[start];
    for (let i = 1; used.has(pick) && i < FALLBACKS.length; i++) {
      pick = FALLBACKS[(start + i) % FALLBACKS.length];
    }
    used.add(pick);
    chosen.set(p.id, pick);
  }
  return chosen;
};

/**
 * Official Blizzard posts from the WoW: Forever forum.
 *
 * Mirrored into Firestore by a scheduled function, so this is a plain read —
 * the forums send no CORS headers and would be unreachable from the browser.
 * Renders nothing at all until posts arrive, which keeps the section out of
 * the page rather than showing an empty shell.
 *
 * Everything links back to the original: these are Blizzard's words, shown as
 * a title, a byline and a short excerpt.
 */
export default function BluePosts() {
  const [posts, setPosts] = useState<BluePost[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const unsubs: (() => void)[] = [];

    (async () => {
      const { firebaseEnabled, firestore } = await import("../../lib/firebase");
      if (!firebaseEnabled || cancelled) return;
      const { collection, limit, onSnapshot, orderBy, query } = await import("firebase/firestore");
      if (cancelled) return;

      unsubs.push(
        onSnapshot(
          query(collection(firestore(), "blueposts"), orderBy("createdAt", "desc"), limit(3)),
          (snap) => setPosts(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as BluePost)),
          (e) => console.warn("blueposts", e.message),
        ),
      );
      if (cancelled) unsubs.forEach((u) => u());
    })();

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, []);

  if (!posts?.length) return null;

  const art = fallbacksFor(posts);
  const pictureFor = (p: BluePost) => p.image || art.get(p.id) || fallbackFor(p.id);

  return (
    <section className="blue" id="blizzard">
      <div className="wrap">
        <div className="blue-head">
          <h2>
            {/* The Forever mark, not the generic blue dot that used to sit
                here: every post in this row comes from the Forever forum, and
                the chip on each card already says "blue post". */}
            <span className="forever-mark" aria-hidden="true" />
            Straight from Blizzard
          </h2>
          <a
            className="blue-all"
            href="https://us.forums.blizzard.com/en/wow/c/wow-forever/346"
            target="_blank"
            rel="noopener"
          >
            The Forever forum ↗
          </a>
        </div>

        <div className="blue-grid">
          {posts.map((p) => (
            <a className="blue-card" key={p.id} href={p.url} target="_blank" rel="noopener">
              <span className="blue-shot">
                <img
                  src={pictureFor(p)}
                  alt=""
                  loading="lazy"
                  /* A video thumbnail is Blizzard's URL, not ours, and
                     maxresdefault does not exist for every video. Fall back to
                     our own art rather than leaving a broken frame. */
                  onError={(e) => {
                    const img = e.currentTarget;
                    const fallback = art.get(p.id) ?? fallbackFor(p.id);
                    if (!img.src.endsWith(fallback)) img.src = fallback;
                  }}
                />
              </span>
              <span className="blue-body">
                <span className="blue-meta">
                  <span className={p.kind === "video" ? "chip chip-video" : "chip"}>
                    {p.kind === "video" ? "Video" : "Blue post"}
                  </span>
                  <span className="blue-when">{fmt(p.createdAt)}</span>
                </span>
                <span className="blue-title">{p.title}</span>
                {p.excerpt && <span className="blue-excerpt">{p.excerpt}</span>}
                <span className="blue-more">{p.kind === "video" ? "Watch" : "Read it"} →</span>
              </span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
