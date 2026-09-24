# bloodoathguild.com

Website for **Blood Oath**, a Horde guild forming for *World of Warcraft: Forever*
(launch **November 4, 2026**; beta opened Sep 17, 2026).

Vite + React + TypeScript front end, with Firebase (Hosting, Auth, Firestore,
Storage, Functions) planned for auth, the admin panel and member features.

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

`predev` and `prebuild` run `scripts/sync-assets.mjs`, which copies
`prototype/assets` into `public/assets`. The assets live in the prototype so
there is only one copy in git; `public/assets` is generated and gitignored.

| Script | What it does |
| --- | --- |
| `npm run dev` | Dev server on :5173 |
| `npm run build` | Typecheck, then production build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc -b --noEmit` |
| `npm run sync:assets` | Refresh `public/assets` from `prototype/assets` |
| `npm run emulators` | Firebase emulator suite (UI on :4000) |
| `npm test` | Firestore security-rules tests (needs Java) |

## The prototype is the visual spec

`prototype/index.html` is the approved design: one self-contained page of HTML,
CSS and vanilla JS. The React app is a 1:1 port of it and should stay that way
unless the design is deliberately changed.

View it over HTTP, never `file://` — Chrome blocks CSS `mask-image` from file
URLs and the Horde symbol disappears:

```bash
npx serve prototype -l 3111
```

With that running, the dev server also proxies it at
**http://localhost:5173/proto/**, same-origin, which makes it easy to diff the
port against the original (computed styles, bounding boxes, text) in one page.

`reference/hero-mist-shader.js` is the hero WebGL shader extracted verbatim.

## Layout

```
index.html                 Vite entry (fonts, meta)
scripts/sync-assets.mjs    prototype/assets -> public/assets
prototype/                 approved design + all media (source of truth)
reference/                 hero shader, extracted verbatim
docs/                      design system, architecture, content, media
src/
  main.tsx  routes.tsx     entry and router
  data/guild.json          all editable content (the future Firestore model)
  types/guild.ts           types for the above
  styles/                  the prototype's stylesheet, split into partials
  lib/                     theme, toast, countdown, reduced-motion helpers
  components/
    layout/                header, mobile nav, footer
    hero/                  shader, scenes, wordmark, countdown
    sections/              strip, programs, roadmap, recruiting, news, join, faq, final CTA
    ui/                    command palette
  pages/                   home, login, OAuth callback, member profile
functions/                 Cloud Functions: OAuth exchange, character import, roles
firestore.rules            role checks against custom claims
```

### Styles

`src/styles/` is the prototype's single `<style>` block split into partials and
re-imported from `styles/index.css` **in the original order**, so the cascade is
identical and each partial diffs cleanly against the prototype. Selectors are
unchanged — no CSS Modules, no renaming. The only edit is the `horde-mask` URL
in `hero.css`, which is root-absolute because the CSS no longer sits beside the
assets.

### Content

Everything editable lives in `src/data/guild.json`, shaped toward the Firestore
model in [docs/architecture.md](docs/architecture.md). Placeholders still to be
filled in: realm, Discord invite URL, member count.

## Docs

- [docs/firebase-setup.md](docs/firebase-setup.md) — **start here** for the project, OAuth apps and secrets
- [docs/battlenet.md](docs/battlenet.md) — Battle.net sign-in, account linking, character import
- [docs/design-system.md](docs/design-system.md) — tokens, type, hero and section specs
- [docs/architecture.md](docs/architecture.md) — target stack, auth, roles, data model, pages, milestones
- [docs/content.md](docs/content.md) — the facts site copy has to stay consistent with
- [docs/media.md](docs/media.md) — video encoding settings, source clips, licensing notes

## Ground rules

1. **The hero blood-mist shader does not change.** Port the GLSL and its JS
   setup exactly as in `reference/hero-mist-shader.js`.
2. **Do not re-encode the video clips smaller.** Settings are in
   [docs/media.md](docs/media.md).
3. **No zoomed-in video.** The hero video spans full width at the clips' own
   widescreen aspect and fades into the mist; no `object-fit: cover` in a
   tall box, no push-in zoom.
4. Ask before creating billable resources or changing DNS.

Fan site. World of Warcraft is a trademark of Blizzard Entertainment.
