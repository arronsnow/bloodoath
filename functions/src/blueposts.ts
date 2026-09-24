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
    headers: { Accept: "application/json", "User-Agent": "bloodoathguild.com (guild site)" },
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
  return all
    .flat()
    .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
    .filter((p) => !isHousekeeping(p))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
