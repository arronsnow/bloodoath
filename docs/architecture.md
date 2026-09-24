# Architecture

## Stack

- **Frontend:** Vite + React + TypeScript, React Router with public routes and
  an authenticated area. Plain CSS (variables / partials) as in the prototype —
  no UI kit that fights the design.
- **Firebase:** Hosting (custom domain bloodoathguild.com), Auth, Firestore,
  Storage (videos, icons, news images), Cloud Functions.

Node 20+ is required for the current Firebase CLI. Cloud Functions require the
**Blaze** (pay-as-you-go) plan; at guild scale the cost should be about $0, but
set a budget alert.

## Auth

- **Discord login is the primary option.** Firebase has no native Discord
  provider, so implement OAuth2 (Authorization Code) with a Cloud Function that
  exchanges the code, fetches the Discord user (`identify` scope, optionally
  `guilds.members.read` later) and mints a Firebase **custom token**. Store
  discordId, username and avatar on the member doc.
- **Google login** via the native Firebase provider.
- **Email/password** as a separate option.

## Roles

`member`, `officer`, `admin`, carried as Firebase **custom claims** set by an
admin-only callable function and enforced in Firestore/Storage security rules.
Officers edit content and manage events and applications; admins also manage
roles. Rules get unit tests in the emulator.

## Data model

First draft — `src/data/guild.json` mirrors the content half of it today.

- `site/settings` — realm, discordUrl, launchAt (timestamp), heroScenes[]
  (storage paths + poster, in order), sceneSeconds, status strip values,
  recruitingOpen
- `site/content/roadmap/{id}` — when, title, text, state (`done|now|next`), order
- `site/content/classes/{class}` — status (`open|limited|closed`), roles[], order, icon path
- `site/content/programs/{id}` — bento card copy and tags
- `site/content/faq/{id}`
- `news/{id}` — title, tag, body markdown, cover image, publishedAt, author uid, draft flag
- `blueposts/{postId}` — Blizzard's official WoW: Forever forum posts, mirrored
  every 30 min by `syncBluePostsScheduled`. Title, author, excerpt, url,
  createdAt. Public read, no client writes. See [blueposts.md](blueposts.md).
- `members/{uid}` — displayName, discord {id, username, avatar}, providers[],
  role (mirror of the claim, for display only), joinedAt, timezone, notes
- `members/{uid}/characters/{id}` — name, race, class, level, spec/role
  (`tank|healer|melee|ranged`), main (bool), professions[{name, skill}]
- `events/{id}` — type (`raid|dungeon|pvp|social`), title, size (10|20|40|null),
  startsAt (nullable, dates can be TBD), status (`tbd|scheduled|done|cancelled`),
  description, createdBy
- `events/{id}/signups/{uid}` — characterId, role, status
  (`confirmed|tentative|bench|declined`), note, updatedAt
- `applications/{id}` — the wizard's fields, applicant uid if signed in, status
  (`new|accepted|declined`), reviewedBy, reviewedAt

## Auth, in one line

Google and email/password use native Firebase providers. Discord and Battle.net
have no native provider, so a Cloud Function exchanges the code and mints a
custom token. Battle.net doubles as the character-import link — see
[battlenet.md](battlenet.md).

## Pages

- **Public:** home (the prototype), news list and detail, recruiting, apply
- **Member (`/me`):** profile, characters and professions CRUD, event list with sign-up
- **Admin (`/admin`):**
  - site settings, including hero scene order and uploads
  - roadmap, recruiting board, programs, FAQ, news editor
  - events: create, set size and date, view the roster by role
  - applications queue, member and role management

The application wizard should write to `applications`, keeping the
copy-to-Discord output as a fallback.

## Milestones

1. ~~Scaffold Vite + React + TS and port the prototype 1:1 as static React,
   content from a local JSON mirroring the prototype's `GUILD` object.~~ **Done.**
2. ~~Firebase project + Hosting + emulators. Move content reads to Firestore
   with a seed built from `guild.json`.~~ **Done bar Hosting.** Firestore,
   Storage, Functions and rules are deployed to `blood-oath-guild`; content is
   served from Firestore with the JSON as the build-time default.
3. ~~Auth: Google, email, Discord and Battle.net custom-token functions; roles
   via custom claims plus security rules.~~ **Written, pending project config —
   see [firebase-setup.md](firebase-setup.md).** Rules covered by 15 emulator
   tests (`npm test`).
4. ~~Admin panel for all site content.~~ **Done.** `/admin`, officer and above.
   Site settings plus a schema-driven editor at `/admin/:key` covering roadmap,
   recruiting board, programs, FAQ and news — add, edit, reorder, delete. The
   overview seeds Firestore from `src/data/guild.json` using the signed-in
   officer's own credentials, so no service-account key is needed.
5. Member dashboard: characters and professions.
6. Events and sign-ups (raids 10/20/40, dungeon groups, PvP, social).
7. Applications pipeline.
8. Custom domain, deploy, budget alert.

Ask before creating billable resources or changing DNS.
