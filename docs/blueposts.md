# Blue posts

Official Blizzard posts from the **WoW: Forever** forum, mirrored into
Firestore and shown alongside the guild's own news.

## Where they come from

Blizzard's forums run Discourse, so this needs no scraping and no third-party
tracker. One search request with a group filter returns exactly the staff posts
in one category:

```
https://us.forums.blizzard.com/en/wow/search.json?q=%23wow-forever%20group%3Acommunity-manager
```

Things that do **not** work, so nobody retries them:

- `news.blizzard.com/en-us/feed/world-of-warcraft` is not a feed. Despite the
  URL it serves an HTML single-page app, and every RSS variant 404s.
- Discourse group feeds (`/g/<group>/posts.rss`) are not exposed publicly.
- `bluetracker.wowclassicui.com/rss` does work, but it is unofficial and mixes
  in every other Blizzard game.

## Identifying a blue

Staff are identified by Discourse group, not by guesswork. `Kaivax` reports
`title: "Community Manager"` and `primary_group_name: "community-manager"`.

Of the candidate groups only `community-manager` currently has posts;
`game-designer`, `technical-support` and `blizzard-employee` return nothing but
are queried anyway so a designer starting to post does not silently go missing.

## Rate limiting

Discourse rate-limits search hard. The first version fired all four group
queries with `Promise.all` and got a 429 on the way in, which emptied the feed.
They now run sequentially, 1.2s apart, and back off once on a 429. Four requests
every thirty minutes is not worth rushing.

## What is stored

Title, author, timestamp, Discourse's own short excerpt (capped at 280
characters) and a link back to the original. Never the full post. The words are
Blizzard's; a fan site quoting a couple of lines with attribution is the same
posture as the footer's trademark notice.

`blueposts/{postId}` is world-readable and writable by nobody — not even an
admin, since the next sync would overwrite an edit anyway.

## Functions

| Function | Trigger | Purpose |
| --- | --- | --- |
| `syncBluePostsScheduled` | every 30 min | Mirror the feed |
| `syncBluePosts` | callable, officer | The same sync on demand |

## Pictures

Discourse's search endpoint returns no image — `image_url` is not even present
on the topic objects it serves — so the sync spends one extra request per topic
on `/t/{id}.json` and takes the first real image out of the opening post's
rendered HTML, skipping emoji, avatars and plugin chrome. Blizzard's
announcements are mostly video embeds, and the onebox leaves the video
thumbnail there to be found; that is where the "Video" chip comes from.

Only the newest few topics are looked up (`IMAGE_LOOKUPS`), spaced like the
searches. A picture for a post nobody will see is a request spent against the
rate limit that emptied this feed once already.

Plenty of posts are plain text and will never have one. Those fall back to the
site's own scene art, chosen so that no two cards in a row show the same still,
and a thumbnail that 404s falls back the same way.
