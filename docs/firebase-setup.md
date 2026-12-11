# Firebase and OAuth setup

## Current state

| | |
| --- | --- |
| Project | `blood-oath-guild` (number 776832553504) |
| Web app | `1:776832553504:web:9929c6184c2698a5d42245` |
| Firestore | `(default)`, **nam5** (US multi-region), rules + indexes deployed |
| Plan | Blaze, enabled (free trial credit, ~Dec 2026) |
| Functions | all 8 deployed, Node 22 gen2, us-central1, running as firebase-adminsdk |
| Storage | bucket not created yet (console "Get Started") |
| Auth providers | Google + Email/Password enabled; verified end to end |
| Admin | admin@arronsnow.com holds the admin claim; site/bootstrap latched |
| Battle.net | client id and secret set; sign-in, linking and the namespace probe all verified |
| Discord | client id `1552858751789432912`, secret set, sign-in and linking live |
| Twitch | client id `9z34gwlt5aaeg19ofkrpa7vrpmplku`, secret set, sign-in and linking live |
| Email link | live, nothing to configure |

### Getting Functions to build on a fresh project

First deploys fail with *"Could not build the function due to a missing
permission on the build service account."* Two separate things cause it, and
the second is easy to misdiagnose as the first:

1. **Compute Engine API is not enabled.** Functions gen2 build as
   `PROJECT_NUMBER-compute@developer.gserviceaccount.com`, and that account is
   only created when Compute Engine is first enabled. Before that it does not
   exist, so there is nothing to grant a role *to*. Enable
   `compute.googleapis.com` first.

2. **The account has no roles.** Under an organization, the
   `iam.automaticIamGrantsForDefaultServiceAccounts` policy suppresses the
   automatic Editor grant, so the account is created with zero bindings. It
   therefore does **not** appear on the IAM page at all — that page only lists
   principals that already hold a role. Check **IAM & Admin → Service
   Accounts** instead, which lists accounts regardless of bindings.

   Grant it **Cloud Build Service Account** (`roles/cloudbuild.builds.builder`)
   via IAM → Grant access. That one role covers Artifact Registry, the build
   staging bucket and logs. Allow a minute for propagation before retrying.

```bash
# with gcloud, both steps are:
gcloud services enable compute.googleapis.com --project blood-oath-guild
gcloud projects add-iam-policy-binding blood-oath-guild   --member=serviceAccount:776832553504-compute@developer.gserviceaccount.com   --role=roles/cloudbuild.builds.builder
```

The deploy grants `roles/secretmanager.secretAccessor` on each secret to that
same account automatically, so no extra work there.

### Functions run as the Firebase Admin SDK account

`FUNCTIONS_SERVICE_ACCOUNT` is **not** a usable name in `functions/.env` —
Cloud Functions reserves the `FUNCTIONS_` prefix and strips it silently, with
no deploy error. The setting simply never arrives, and the deploy reports "no
changes detected" because the endpoint definition is unchanged. It is called
`RUNTIME_SERVICE_ACCOUNT` here for that reason.

### The compute service account needs runtime roles too

`776832553504-compute@developer.gserviceaccount.com` is both the build identity
and the **runtime** identity for gen2 functions. Under an organization it is
created with no role bindings at all, so beyond the build role it also needs
permission to do the things the functions actually do. Otherwise deploys
succeed, requests arrive, and the code throws:

```
FirebaseAuthError: auth/insufficient-permission
  Credential implementation provided to initializeApp() ... has insufficient
  permission to access the requested resource.
```

**This project sidesteps it** by running the functions as
`firebase-adminsdk-fbsvc@blood-oath-guild.iam.gserviceaccount.com` instead (see
`setGlobalOptions` in `functions/src/index.ts`). That account is created with
Firebase Authentication Admin, Service Account Token Creator and Firestore
access already, so nothing had to be granted, and the identity that builds every
container in the project stays narrow.

If you would rather use the default compute account, grant it all three at once
(IAM → Grant access → that principal):

| Role | Id | Why |
| --- | --- | --- |
| Firebase Authentication Admin | `roles/firebaseauth.admin` | `getUser`, `setCustomUserClaims`, `createUser`, `revokeRefreshTokens` |
| Cloud Datastore User | `roles/datastore.user` | every Firestore read and write the functions do |
| Service Account Token Creator | `roles/iam.serviceAccountTokenCreator` | `createCustomToken` signs via the IAM signBlob API, which needs this **on the account itself** |

That third one is the easy one to miss: Discord and Battle.net sign-in both mint
custom tokens, and without it they fail at the last step even though everything
else works.

Granting `roles/editor` instead would also work — that is what the default
compute account normally carries — but these three are the actual surface.

```bash
# with gcloud
for R in roles/firebaseauth.admin roles/datastore.user roles/iam.serviceAccountTokenCreator; do
  gcloud projects add-iam-policy-binding blood-oath-guild     --member=serviceAccount:776832553504-compute@developer.gserviceaccount.com --role=$R
done
```

### Callables 403 if they were first deployed under a restrictive org policy

Symptom: every callable returns `FirebaseError: internal` in the browser, and a
raw POST to the function URL returns Google's HTML **403 Forbidden** page rather
than a JSON error from our code. That 403 is Cloud Run refusing the request
before the function runs.

Cause: callables need `allUsers` granted `roles/run.invoker`. Two things have to
line up, and the order matters.

1. **Domain restricted sharing** (`iam.allowedPolicyMemberDomains`), inherited
   from the organization, blocks any binding to `allUsers`. Override it for this
   project: Cloud console → IAM & Admin → Organization Policies → Domain
   restricted sharing → Manage policy → **Override parent's policy** → add a
   rule → **Allow all** → Set policy. The Rules section does not appear until
   the override radio is selected, and "Set policy" stays clickable while still
   on "Inherit", which saves a no-op that looks like success.

2. **firebase-tools only grants the binding when a callable is created.** In
   `release/fabricator.js` the create path has an `isCallableTriggered` branch
   calling `setInvokerCreate(..., ["public"])`; the update path handles https,
   task queue, blocking and scheduled triggers and has no callable branch. So a
   callable first deployed while step 1 was still blocking stays private
   forever — redeploying will not fix it, and an `invoker` option makes no
   difference because create hardcodes `["public"]` and update ignores it.

   Delete the functions and deploy again:

   ```bash
   npx firebase functions:delete ensureMember battlenetSignIn claimFirstAdmin      discordSignIn linkBattlenet probeNamespaces setRole syncCharacters      --region us-central1 --force
   npx firebase deploy --only functions
   ```

   They hold no state, so this costs nothing but a couple of minutes.

Verify with an unauthenticated call. Reaching our code looks like JSON:

```bash
curl -s -X POST https://us-central1-blood-oath-guild.cloudfunctions.net/ensureMember   -H "Content-Type: application/json" -d '{"data":{}}'
# good: {"error":{"status":"UNAUTHENTICATED",...}}
# bad:  <html>...403 Forbidden...</html>
```

### The secrets are placeholders

`DISCORD_CLIENT_SECRET` and `BATTLENET_CLIENT_SECRET` currently hold
`PLACEHOLDER_REPLACE_BEFORE_USE`. They exist only because the CLI refuses to
deploy *any* function while *any* function in the codebase references a missing
secret. Replace both before either provider will work:

```bash
firebase functions:secrets:set DISCORD_CLIENT_SECRET
firebase functions:secrets:set BATTLENET_CLIENT_SECRET
firebase deploy --only functions
```

Note on the Firestore location: `firebase deploy` creates the database
implicitly and defaults to `nam5` rather than a single region. It is permanent.
`nam5` spans us-central1 and us-east1, so Functions in us-central1 still hit a
local replica; it costs roughly 1.7x a single region, which at guild scale is
pennies either way.

## 1. Firebase project

**Done.** For reference, this is what it took:

```bash
npx firebase login          # must run in a real terminal, not a non-interactive shell
npx firebase projects:create <id> --display-name "Blood Oath"
```

Two things bite here. Project ids are global, so short names are usually taken
(`bloodoath` and `bloodoathguild` both were). And `projects:create` fails with
`Callers must accept Terms of Service` until the account has opened
https://console.cloud.google.com once — the Firebase ToS is a *separate*
acceptance, and missing that one surfaces as an opaque 403 from `:addFirebase`.
If the CLI stalls on either, create the project in the Firebase console
instead; it walks you through both acceptances.

Then point the repo at it. `.firebaserc` ships with an empty `projects` map on
purpose — the Firebase CLI validates the active project on *every* command
(including `login`), so a placeholder string in there breaks the CLI before you
have even signed in.

```bash
npx firebase use --add
```

Create the web app and grab its config:

```bash
npx firebase apps:create WEB "Blood Oath site"
npx firebase apps:sdkconfig WEB
```

Copy those values into `.env.local` (start from `.env.example`).

## 2. Blaze plan and a budget alert

Cloud Functions need the pay-as-you-go plan. This is the only step that costs
anything, and at guild scale it should round to zero.

1. https://console.firebase.google.com → project → ⚙ → Usage and billing →
   Modify plan → Blaze, attach a billing account.
2. **Set the budget alert before you walk away:** Google Cloud console →
   Billing → Budgets & alerts → Create budget. A $5/month budget with alerts at
   50/90/100% is plenty of warning.

## 3. Enable the sign-in providers

Firebase console → Authentication → Sign-in method:

- **Google** — enable, set the support email.
- **Email/Password** — enable.
- Discord and Battle.net need nothing here; they come in as custom tokens.

Authentication → Settings → Authorized domains: add `bloodoathguild.com`
(`localhost` is there by default).

## 4. Discord OAuth app

https://discord.com/developers/applications → New Application → OAuth2.

- Redirects: `http://localhost:5173/auth/callback` **and**
  `https://bloodoathguild.com/auth/callback`
- Copy the **Client ID** → `VITE_DISCORD_CLIENT_ID` in `.env.local` and
  `DISCORD_CLIENT_ID` in `functions/.env`
- Copy the **Client Secret** → step 6

## 4b. Twitch OAuth app

https://dev.twitch.tv/console/apps → Register Your Application.

- **Name**: `Blood Oath`
- **OAuth Redirect URLs**: `http://localhost:5173/auth/callback` **and**
  `https://bloodoathguild.com/auth/callback`
- **Category**: Website Integration
- Copy the **Client ID** → `VITE_TWITCH_CLIENT_ID` in `.env.local` and
  `TWITCH_CLIENT_ID` in `functions/.env`
- **New Secret** → `firebase functions:secrets:set TWITCH_CLIENT_SECRET`

**Done.** One thing worth knowing about verifying it: Twitch defers redirect-URI
validation until *after* the user authenticates, so hitting the authorize
endpoint from outside only proves the client id is real — a wrong redirect still
sails through to the login page. A bad client id does fail immediately with
`{"status":400,"message":"invalid client"}`. The redirect can only be confirmed
by completing a real sign-in.

## 5. Battle.net OAuth client

https://develop.battle.net/access/clients → Create Client.

- Redirect URLs: the same two `/auth/callback` URLs as above
- Service URL: `https://bloodoathguild.com`
- Copy the **Client ID** → `VITE_BATTLENET_CLIENT_ID` and `BATTLENET_CLIENT_ID`
- Copy the **Client Secret** → step 6

Blizzard's API terms require the app to be non-commercial and to credit the
data source. That's fine for a fan guild site.

## 6. Secrets

Client secrets never go in a file — they live in Secret Manager:

```bash
npx firebase functions:secrets:set DISCORD_CLIENT_SECRET
npx firebase functions:secrets:set BATTLENET_CLIENT_SECRET
```

Non-secret function params go in `functions/.env` (see
`functions/.env.example`).

## 6b. Request-to-join and the Approve / Deny buttons

When somebody signs up on the site, `announceJoin` posts them to the Discord
**#request-to-join** channel (`1554987202600108126`) with Approve and Deny
buttons, and `discordInteractions` handles the press.

This is a bot, not a channel webhook. Only an application may attach
components to a message, so a webhook could post the notice but never the
buttons. An earlier build kept a webhook as a fallback; it was removed because
it bought nothing and cost a second credential that every deploy validated --
and a secret with no versions aborts the entire deploy, including functions
that never referenced it.

1. **Developer Portal** -> your application -> *Bot* -> **Reset Token**, copy
   it, then:

   ```bash
   npx firebase functions:secrets:set DISCORD_BOT_TOKEN
   ```

2. Invite the bot. Permissions `19456` -- View Channel, Send Messages and
   **Embed Links**. Without Embed Links Discord accepts the post and strips
   the content, so the channel fills with blank messages.

   ```
   https://discord.com/oauth2/authorize?client_id=<app id>&scope=bot&permissions=19456
   ```

   Leave all three Privileged Gateway Intents off: nothing here reads
   messages. The bot shows permanently offline because it never connects to
   the gateway, which is correct -- it only answers HTTPS callbacks.

   If #request-to-join is private, grant the bot on the channel itself.
   Server-wide permissions do not override a channel that denies them.

3. Copy the application's **Public Key** into `functions/.env` as
   `DISCORD_PUBLIC_KEY`. Not a secret: it is what interactions are verified
   *against*, never signed with.

4. Deploy, so the endpoint exists before Discord reaches for it:

   ```bash
   npx firebase deploy --only functions
   ```

5. Paste the `discordInteractions` URL --
   `https://us-central1-blood-oath-guild.cloudfunctions.net/discordInteractions`
   -- into *General Information* -> **Interactions Endpoint URL**, two thirds
   down the page. Discord sends a signed PING and refuses to save unless it
   verifies, so a clean save proves the whole chain.

**Officers must link Discord on the site.** A press is matched to a member by
`discord.id`, and the role then read from the Auth custom claim, the only
authoritative copy. An officer who has not linked Discord under *Profile ->
Sign-in methods* gets a private "not yours to decide" reply. Standing in the
right channel is deliberately not enough.

**What the buttons do.** Approve sets the `member` claim, revokes refresh
tokens so it bites immediately rather than in an hour, and stamps the member
document. Deny stamps it and leaves them an applicant: nothing is deleted,
though they come off the public roster. Either way the message is edited in
place -- outcome appended, buttons removed -- so there is one row per
applicant and no double decisions.

With no bot configured the notification is skipped and sign-up is unaffected.

## 7. First deploy

```bash
npm run build
npx firebase deploy --only firestore:rules,storage,functions,hosting
```

## 8. Make yourself an admin

Roles are custom claims and `setRole` is admin-only, so the first admin is a
chicken-and-egg problem. `claimFirstAdmin` solves it without ever downloading a
service-account key.

`functions/.env` already has:

```
BOOTSTRAP_ADMIN_EMAIL=admin@arronsnow.com
```

Then:

1. Sign in at `/login` with **Google**, using that address. It has to be Google
   or a verified email/password account — Discord and Battle.net don't give us
   a trustworthy email, so the function refuses them.
2. Go to `/me` → **Claim admin**.

The call checks the email matches, that the provider marked it verified, and
flips a latch at `site/bootstrap` inside a transaction — so it can only ever
succeed once. No client can write that latch, not even an officer. After that,
every role change goes through `setRole` from the admin panel.

## 9. Answer the Forever namespace question

This is the piece that gates character import.

1. Sign in with the Battle.net account that has your **Forever beta**
   characters.
2. Go to `/me` → **Probe namespaces** (admin only).
3. It runs your token against every candidate namespace and reports which ones
   return characters.
4. Put the winner in Firestore at `site/settings.wowNamespace` (and
   `wowRegion`, default `us`). Character sync switches itself on.

If nothing comes back, Forever isn't exposed through the Profile API yet and
we check again closer to launch. Candidates currently tried are in
`functions/src/config.ts`.

## Local development

```bash
npm run dev                       # app on :5173
npx serve prototype -l 3111       # prototype, also proxied at /proto/
npx firebase emulators:start      # auth, firestore, functions, storage, UI on :4000
```

Set `VITE_USE_EMULATORS=true` in `.env.local` to point the app at the emulators
instead of the live project.

## Why there are no Firestore triggers

Everything server-side here is a callable or a scheduled job. There is no
`onDocumentWritten` anywhere, and that is deliberate rather than accidental.

`publicProfiles` started life as a Firestore trigger mirroring `members`, which
is the better design — a trigger cannot be bypassed and it self-heals if a doc
is edited straight from the console. It could not be deployed. Firestore
triggers run through Eventarc, and Eventarc rejected every attempt with
`Permission 'eventarc.events.receiveEvent' denied`, including after granting
`roles/eventarc.eventReceiver` and `roles/run.invoker` to the runtime service
account and waiting out propagation. The runtime account here is
`firebase-adminsdk-fbsvc@`, not the compute default that firebase-tools
auto-configures, which is the likely root of it — the same class of problem as
the callable invoker bindings documented above.

The mirror is a plain `syncPublicProfile(uid)` function instead, called from
every callable that writes a mirrored field, and the security rules deny members
direct writes to `displayName` and `photoURL` so the callable is the only route.
The project therefore needs no Eventarc, no Pub/Sub and none of their IAM, and
the public profile updates synchronously with the action that changed it.

If you ever do want a trigger, expect to fix the Eventarc grants first, and
expect the runtime service account to be the thing that needs them.
