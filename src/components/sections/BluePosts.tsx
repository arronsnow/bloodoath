import { useEffect, useState } from "react";

export interface BluePost {
  id: string;
  title: string;
  author: string;
  excerpt: string;
  url: string;
  createdAt: string;
}

const fmt = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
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
          query(collection(firestore(), "blueposts"), orderBy("createdAt", "desc"), limit(5)),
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

  return (
    <div className="blue">
      <div className="blue-head">
        <h3>Straight from Blizzard</h3>
        <a
          className="blue-all"
          href="https://us.forums.blizzard.com/en/wow/c/wow-forever/346"
          target="_blank"
          rel="noopener"
        >
          The Forever forum ↗
        </a>
      </div>
      <ul className="blue-list">
        {posts.map((p) => (
          <li key={p.id}>
            <a href={p.url} target="_blank" rel="noopener">
              <span className="blue-meta">
                <span className="blue-dot" aria-hidden="true" />
                {p.author} · {fmt(p.createdAt)}
              </span>
              <span className="blue-title">{p.title}</span>
              {p.excerpt && <span className="blue-excerpt">{p.excerpt}</span>}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
