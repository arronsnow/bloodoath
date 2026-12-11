/**
 * Official Blizzard posts from the WoW: Forever forum.
 *
 * Blizzard's forums run Discourse, which means this needs no scraping and no
 * third-party tracker: one search request with a group filter returns exactly
 * the staff posts in one category. `news.blizzard.com`'s "feed" URL serves an
 * HTML app rather than RSS, and Discourse's group feed endpoints are not
 * exposed publicly, so search is the supported route.
 *
 * Only a title, author, timestamp and Discourse's own short excerpt are kept,
 * and every record links back to the original. The posts are Blizzard's, and a
 * fan site quoting a couple of lines with attribution is the same posture as
 * the footer's trademark notice.
 */

const FORUM = "https://us.forums.blizzard.com/en/wow";

/** Category slug for WoW: Forever (id 346). */
export const FOREVER_CATEGORY = "wow-forever";

/**
 * Blizzard staff groups to treat as "blue". Only community-manager currently
 * has any posts; the others are here so a designer or support account starting
 * to post does not silently go missing.
 */
export const BLUE_GROUPS = ["community-manager", "game-designer", "technical-support", "blizzard-employee"];

/** How many of the newest posts get a picture looked up. The page shows three. */
const IMAGE_LOOKUPS = 6;

interface SearchPost {
  id: number;
  username: string;
  name?: string;
  created_at: string;
  blurb?: string;
  topic_id: number;
  post_number: number;
  avatar_template?: string;
}

interface SearchTopic {
  id: number;
  title: string;
  slug: string;
  category_id?: number;
}

export interface BluePost {
  id: string;
  postId: number;
  topicId: number;
  postNumber: number;
  title: string;
  author: string;
  excerpt: string;
  url: string;
  createdAt: string;
  group: string;
  /** First image in the post, when it has one. See topicImage. */
  image?: string;
  /** "video" when that image came from an embedded video. */
  kind?: "video" | "post";
}

const clean = (html: string) =>
  html
    .replace(/<[^>]*>/g, "")
    // Discourse's blurb inlines link hrefs as text, so a post that embeds a
    // video reads as "…coming soon https://www.youtube.com/watch …". Drop bare
    // URLs: the card links to the original anyway.
    .replace(/https?:\/\/\S+/g, "")
    // …and relative forum links, which come through as raw paths.
    .replace(/\/en\/[a-z0-9-]+\/t\/\S+/gi, "")
    .replace(/&hellip;/g, "…")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function searchGroup(group: string, attempt = 0): Promise<BluePost[]> {
  const q = encodeURIComponent(`#${FOREVER_CATEGORY} group:${group}`);
  const res = await fetch(`${FORUM}/search.json?q=${q}`, {
    headers: { Accept: "application/json", "User-Agent": "honorboundguild.com (guild site)" },
  });

  // Discourse rate-limits search hard. Back off once rather than giving up:
  // a 429 on the only group that has posts would empty the feed.
  if (res.status === 429 && attempt < 2) {
    const wait = Number(res.headers.get("retry-after") ?? 0) * 1000 || 3000 * (attempt + 1);
    console.warn(`blueposts: ${group} rate limited, retrying in ${wait}ms`);
    await sleep(wait);
    return searchGroup(group, attempt + 1);
  }

  if (!res.ok) {
    console.warn(`blueposts: search for ${group} failed ${res.status}`);
    return [];
  }

  const data = (await res.json()) as { posts?: SearchPost[]; topics?: SearchTopic[] };
  const topics = new Map((data.topics ?? []).map((t) => [t.id, t]));

  return (data.posts ?? []).flatMap((p) => {
    const t = topics.get(p.topic_id);
    if (!t) return [];
    return [
      {
        id: String(p.id),
        postId: p.id,
        topicId: p.topic_id,
        postNumber: p.post_number,
        title: t.title,
        author: p.name || p.username,
        // Discourse's own excerpt, trimmed further. Never the whole post.
        excerpt: clean(p.blurb ?? "").slice(0, 280),
        url: `${FORUM}/t/${t.slug}/${t.id}/${p.post_number}`,
        createdAt: p.created_at,
        group,
      },
    ];
  });
}

/**
 * The first real image in a post, or nothing.
 *
 * Search returns no image at all — `image_url` is absent from the topic objects
 * that endpoint serves — so this costs one extra request per topic. Worth it:
 * Blizzard's announcement posts are mostly video embeds, and Discourse's onebox
 * leaves the video's thumbnail in the rendered HTML where it can be picked up.
 *
 * Plenty of posts are plain text and will never have one. That is what the
 * fallback art on the client is for; this returns undefined and says nothing.
 */
const SKIP = /\/images\/emoji\/|\/user_avatar\/|letter_avatar|\/plugins\/|\.svg(\?|$)/i;

async function topicImage(topicId: number): Promise<{ image?: string; kind: "video" | "post" }> {
  try {
    const res = await fetch(`${FORUM}/t/${topicId}.json`, {
      headers: { Accept: "application/json", "User-Agent": "honorboundguild.com (guild site)" },
    });
    if (!res.ok) return { kind: "post" };

    const data = (await res.json()) as { post_stream?: { posts?: { cooked?: string }[] } };
    const cooked = data.post_stream?.posts?.[0]?.cooked ?? "";

    for (const m of cooked.matchAll(/<img[^>]+src="([^"]+)"/g)) {
      const src = m[1];
      // Emoji, avatars and plugin chrome are not illustrations.
      if (SKIP.test(src)) continue;
      if (!/^https?:\/\//.test(src)) continue;
      return { image: src, kind: /youtube|ytimg/i.test(src) ? "video" : "post" };
    }
  } catch (e) {
    console.warn("blueposts: topic image", topicId, (e as Error)?.message);
  }
  return { kind: "post" };
}

/**
 * Moderation housekeeping rather than news. Community managers merge, split and
 * close threads constantly, and those posts carry a blue flair like any other —
 * but "77 posts were merged into an existing topic" is not something a guild's
 * front page should lead with.
 */
const isHousekeeping = (p: BluePost) =>
  /posts? (were|was) merged into|this topic (is now|was) (closed|unlisted)|moved to a new topic/i.test(
    p.excerpt,
  );

export async function fetchBluePosts(): Promise<BluePost[]> {
  // Sequential, spaced. Firing these in parallel trips Discourse's rate limit
  // immediately, and four requests every half hour is not worth rushing.
  const all: BluePost[][] = [];
  for (const [i, group] of BLUE_GROUPS.entries()) {
    if (i) await sleep(1200);
    all.push(await searchGroup(group));
  }

  const seen = new Set<string>();
  const posts = all
    .flat()
    .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
    .filter((p) => !isHousekeeping(p))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  /*
   * One topic request each for the newest few, spaced like the searches above.
   * Bounded on purpose: the front page shows three, and fetching a picture for
   * a post nobody will see is a request spent against a rate limit that has
   * already emptied this feed once.
   *
   * A topic is fetched once even when several of its posts are blue, since the
   * image comes from the opening post either way.
   */
  const wanted = posts.slice(0, IMAGE_LOOKUPS);
  const byTopic = new Map<number, { image?: string; kind: "video" | "post" }>();
  for (const [i, p] of wanted.entries()) {
    if (byTopic.has(p.topicId)) continue;
    if (i) await sleep(600);
    byTopic.set(p.topicId, await topicImage(p.topicId));
  }
  for (const p of wanted) {
    const found = byTopic.get(p.topicId);
    if (found?.image) p.image = found.image;
    p.kind = found?.kind ?? "post";
  }

  return posts;
}
