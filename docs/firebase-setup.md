# Firebase and OAuth setup

One-time setup. Everything in the repo is written and waiting on these values.

## 1. Firebase project

```bash
npx firebase login
npx firebase projects:create bloodoath --display-name "Blood Oath"
```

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
