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
- `site/stats` — `members`, recounted on every sign-in and on account deletion. Public read, no client writes;
  the status strip reads it so "Members signed" is never a number an officer
  has to remember to update. There is deliberately no editable copy in the
  admin panel.
- `members/{uid}` — displayName, username, usernameKey, discord {id, username,
  avatar}, providers[], role (mirror of the claim, for display only), joinedAt,
  utcOffset (minutes east of UTC, chosen by the member because a VPN makes
  detection unreliable), timezone (IANA region, derived from utcOffset and
  never typed — the browser's own zone while the member has not overridden the
  offset, a representative zone for that offset once they have), availability {days: {mon..sun: [{from, to}]}, note}, notes. A day holds
  as many windows as the member needs, and a window whose end is not after
  its start runs past midnight. Private to its owner
  and the officers.
- `publicProfiles/{uid}` — the shareable slice of a member, written only by the server, from
  `syncPublicProfile`: username, usernameKey, displayName, photoURL,
  role, joinedAt. A separate document because Firestore reads are
  all-or-nothing, so the only way to publish *some* of a member is to copy that
  some of it elsewhere. Email, availability, timezone and the identity links are
  deliberately not mirrored. Backs `/u/:username`.
- `usernames/{key}` — uniqueness index, `key` being the lowercased handle.
  Public read so the claim form can say "taken" while typing; written only by
  `setUsername`, in a transaction.
- `members/{uid}/characters/{id}` — name, race, class, level, spec/role
  (`tank|healer|melee|ranged`), main (bool), professions[{name, skill}]
- `events/{id}` — type (`raid|dungeon|pvp|social`), title, size (10|20|40|null),
  startsAt (nullable, dates can be TBD), status (`tbd|scheduled|done|cancelled`),
  description, createdBy
- `events/{id}/signups/{uid}` — characterId, role, status
  (`confirmed|tentative|bench|declined`), note, updatedAt
- `applications/{id}` — the wizard's fields, applicant uid if signed in, status
  (`new|accepted|declined`), reviewedBy, reviewedAt

## Auth

Two different kinds of thing, which is worth keeping straight:

- **Firebase providers** — `google.com` and `password`. Real credentials, stored
  on the auth user, usable to sign in directly.
- **Custom-token identities** — Discord and Battle.net. Firebase has no native
  provider for either, so a Cloud Function exchanges the OAuth code and mints a
  custom token. These live on the **member doc**, not the auth user, and a
  sign-in only works by going back through the function.

An account signed in through Discord (`uid = discord:123`) therefore has *no
Firebase credential at all* — no email, no password, no reset path. If they lose
the Discord account they are locked out with nothing to recover from. That is
why any account can add an email/password credential afterwards:
`linkWithCredential` works on custom-token users too.

### The invariant

**An account can never be left with no way to sign in.** A "way in" is a
Firebase provider or a linked custom-token identity. Enforced in two places:

- The UI disables the last remaining method and says why.
- `unlinkProvider` recounts server-side, because the UI's count is only as good
  as the snapshot it rendered from — two tabs, or a stale page, and somebody
  could unlink their way out of their own account.

The provider you signed in *with* can never be unlinked at all, separately from
the count.

### Why sign-up does not force a password

Requiring one alongside Google would be less secure, not more: it pushes people
toward a weak or reused password on top of an identity provider already stronger
than most of them. The robustness comes from the invariant and from making it
easy to add a password later, not from mandating one up front.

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
