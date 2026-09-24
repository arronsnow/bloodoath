# Battle.net integration

Battle.net is both a **sign-in provider** and the **account link** that character
import runs on — one OAuth round trip does both, so nobody has to link twice.

## Flow

All OAuth comes back to a single route, `/auth/callback`, so only one redirect
URI has to be registered per environment. The provider and the intent ride in
`state`, whose nonce is checked against `sessionStorage` to block a forged
callback.

```
browser  → oauth.battle.net/authorize (scope: openid wow.profile)
         → /auth/callback?code=…&state=…
         → callable Cloud Function with { code, redirectUri }
function → POST oauth.battle.net/token        (client secret, server-side only)
         → GET  oauth.battle.net/oauth/userinfo  → { sub, battletag }
         → mint Firebase custom token for uid `battlenet:<sub>`
browser  → signInWithCustomToken
```

Modes handled by the callback: `signin`, `link`, `sync`, `probe`.

The Blizzard access token is used inside the function call and thrown away. It
never reaches the client and is never written to Firestore.

## Two constraints worth remembering

**No refresh tokens.** Blizzard issues access tokens that last 24 hours with no
refresh endpoint. There is no background sync — a member's roster can only be
pulled while they're present. That's why "Sync characters" is a button that
re-runs the OAuth round trip (usually invisible if their Battle.net session is
alive) rather than a nightly job.

**One BattleTag, one member.** `linkBattlenet` rejects a BattleTag already
linked to a different member, otherwise two accounts could claim the same
roster and character sync would fight over the same documents.

## Probe result, 24 Sep 2026

Ran against a live Battle.net account. Realms in brackets are what identifies
the flavour:

| Namespace | Characters | Realms |
| --- | --- | --- |
| `profile-forever-us` | — | endpoint returns nothing |
| `profile-classic-forever-us` | — | endpoint returns nothing |
| `profile-classic2x-us` | — | endpoint returns nothing |
| `profile-classic1x-us` | 2 | Crusader Strike (Classic Era / SoD) |
| `profile-classic-us` | 4 | Dreamscythe (Classic Anniversary) |
| `profile-us` | 19 | Wyrmrest Accord, Stormrage (retail) |

No namespace returned a Forever realm. The low-level characters under
`profile-classic-us` looked promising until realms were added to the probe —
Dreamscythe is an Anniversary realm, not Forever.

Confirmed conclusive: the account does hold Forever beta characters, and none
of them appear under any namespace.

Corroborated independently through the Game Data API, which needs no user
token, on the same date:

| Dynamic namespace | Realms |
| --- | --- |
| `dynamic-forever-us` | 0 |
| `dynamic-classic-forever-us` | 0 |
| `dynamic-classic2x-us` | 0 |
| `dynamic-classic-us` (control) | 50 |
| `dynamic-us` (control) | 345 |

Two healthy controls mean the negative result is real rather than broken
credentials. **Forever is not in the Battle.net API at all as of 24 Sep 2026.**

## Watching for it to change

`watchForeverApi` runs every six hours on client credentials and records the
result at `site/apiWatch` (world-readable, written only by the function).
`checkForeverApi` is the same check on demand, admin only.

It watches the Game Data realm index rather than the Profile API because
profile data is user-scoped: the namespace probe needs somebody to sit through
an OAuth round trip, so it cannot run unattended. A realm index appearing under
a Forever namespace is the earliest unattended signal that import is possible.

## The open question: which namespace is Forever?

Blizzard scopes profile data per game flavour:

| Flavour | Namespace |
| --- | --- |
| Retail | `profile-{region}` |
| Classic Era | `profile-classic1x-{region}` |
| Anniversary / progression | `profile-classic-{region}` |

**As of Sep 2026 no namespace for Forever has been confirmed.** The developer
portal is a JS app that can't be read server-side and there's been no
announcement. `GET /profile/user/wow` does work for Classic flavours, so the
mechanism exists — we just don't know the string.

`probeNamespaces` (admin-only, writes nothing) exists to settle it: it runs a
real token against every candidate in `functions/src/config.ts` and reports
which return characters. Run it from `/me` with a Forever beta account, then
put the winner in `site/settings.wowNamespace`.

Until that setting exists, `syncCharacters` returns `status: "unavailable"`
rather than silently importing somebody's retail roster.

Also worth knowing: the Classic-flavour profile endpoints have a patchy record
— guild roster and protected-character endpoints have returned 403 for Classic
Era for a long time. Treat the import as best-effort.

## If the API never ships for Forever

There is currently **no fallback** — characters only arrive via import, by
decision. If Nov 4 approaches with no namespace, the alternative is manual
character entry on `/me`. The data shape in `members/{uid}/characters` is
already what a manual form would write, so that's a form and a write, not a
rewrite.

## Functions

| Function | Auth | Purpose |
| --- | --- | --- |
| `battlenetSignIn` | public | Sign in, and record the BattleTag |
| `linkBattlenet` | signed in | Link Battle.net to an existing account |
| `syncCharacters` | signed in | Import the caller's characters |
| `probeNamespaces` | admin | Find out which namespace holds Forever characters |
| `discordSignIn` | public | Same pattern, Discord |
| `setRole` | admin | The only writer of the role claim |
| `claimFirstAdmin` | signed in | One-time first-admin bootstrap, by verified email |
