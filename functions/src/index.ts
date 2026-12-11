import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { onCall, onRequest, HttpsError, type CallableRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { setGlobalOptions } from "firebase-functions/v2";

import { exchangeCode, getJson, assertAllowedRedirect } from "./oauth.js";
import {
  verifyDiscordSignature,
  PING,
  PONG,
  MESSAGE_COMPONENT,
  DEFERRED_UPDATE,
  EPHEMERAL,
} from "./discord-interactions.js";
import {
  DISCORD,
  DISCORD_BOT_TOKEN,
  DISCORD_PUBLIC_KEY,
  DISCORD_CLIENT_ID,
  DISCORD_CLIENT_SECRET,
  DISCORD_JOIN_CHANNEL_ID,
  SITE_URL,
  BATTLENET,
  BATTLENET_CLIENT_ID,
  BATTLENET_CLIENT_SECRET,
  TWITCH,
  TWITCH_CLIENT_ID,
  TWITCH_CLIENT_SECRET,
  allowedRedirects,
  BOOTSTRAP_ADMIN_EMAIL,
  CANDIDATE_NAMESPACES,
  DEFAULT_REGION,
  REGIONS,
  type Region,
} from "./config.js";
import { userInfo, accountCharacters, toStored, localised } from "./battlenet.js";
import { clientToken, realmIndex, DYNAMIC_CANDIDATES, FOREVER_CANDIDATES, type RealmProbe } from "./gamedata.js";
import { fetchBluePosts } from "./blueposts.js";
import { validateUsername } from "./username.js";

initializeApp();

/*
 * Run as the Firebase Admin SDK service account rather than the default
 * compute one.
 *
 * Gen2 functions default to PROJECT_NUMBER-compute@developer, which under an
 * organization is created with no role bindings at all -- so Auth and
 * Firestore calls fail at runtime with auth/insufficient-permission. The
 * firebase-adminsdk account already carries exactly what these functions need
 * (Firebase Authentication Admin, Service Account Token Creator, Firestore),
 * so using it avoids widening a general-purpose identity that also builds
 * every container in the project.
 *
 * Unset falls back to the platform default, which is correct anywhere the
 * compute account does hold the usual Editor role.
 */
const serviceAccount =
  process.env.RUNTIME_SERVICE_ACCOUNT || "firebase-adminsdk-fbsvc@blood-oath-guild.iam.gserviceaccount.com";

setGlobalOptions({
  region: "us-central1",
  maxInstances: 10,
  ...(serviceAccount ? { serviceAccount } : {}),
});

const db = getFirestore();
const auth = getAuth();

/*
 * Callables must be publicly invokable at the Cloud Run layer: the Firebase ID
 * token is checked inside the function, long after infrastructure IAM has
 * decided whether to let the request through at all. Without the allUsers
 * invoker binding the platform returns a bare 403 and our code never runs.
 *
 * firebase-tools grants that binding for callables in the *create* path only
 * (release/fabricator.js -> isCallableTriggered -> setInvokerCreate). Its
 * update path handles https, task queue, blocking and scheduled triggers but
 * has no callable branch, so the binding is never reapplied. Setting an
 * `invoker` option changes nothing — the create path hardcodes ["public"] for
 * callables and the update path ignores it.
 *
 * So if a function is first deployed while something blocks allUsers (an org
 * policy, say), redeploying will not fix it. The function has to be deleted
 * and created again.
 */

/*
 * `applicant` is where everybody starts. It carries the same access `member`
 * used to -- your own profile and the public site -- because the rules gate on
 * isOfficer/isAdmin and isSelf, never on membership. The distinction is who
 * the guild has actually accepted, which is what the roster and the Discord
 * approval are about, not what the security rules allow.
 */
type Role = "applicant" | "member" | "officer" | "admin";
const ROLES: Role[] = ["applicant", "member", "officer", "admin"];

const requireAuth = (req: CallableRequest): string => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  return req.auth.uid;
};

const requireAdmin = (req: CallableRequest): string => {
  const uid = requireAuth(req);
  if (req.auth?.token.role !== "admin") throw new HttpsError("permission-denied", "Admins only.");
  return uid;
};

const requireOfficer = (req: CallableRequest): string => {
  const uid = requireAuth(req);
  const role = req.auth?.token.role;
  if (role !== "officer" && role !== "admin") {
    throw new HttpsError("permission-denied", "Officers only.");
  }
  return uid;
};

const readCode = (data: unknown): { code: string; redirectUri: string } => {
  const { code, redirectUri } = (data ?? {}) as Record<string, unknown>;
  if (typeof code !== "string" || !code) throw new HttpsError("invalid-argument", "Missing code.");
  if (typeof redirectUri !== "string" || !redirectUri)
    throw new HttpsError("invalid-argument", "Missing redirectUri.");
  assertAllowedRedirect(redirectUri, allowedRedirects());
  return { code, redirectUri };
};

/**
 * Give an existing account the member role on first sight. Roles are only ever
 * escalated by setRole, so re-running this can never demote or promote anyone.
 */
async function ensureRole(uid: string): Promise<Role> {
  const user = await auth.getUser(uid);
  const existing = user.customClaims?.role as Role | undefined;
  if (existing) return existing;
  await auth.setCustomUserClaims(uid, { ...user.customClaims, role: "applicant" });
  return "applicant";
}

/**
 * Merge into a member doc, stamping joinedAt only the first time. A plain
 * set({...}, {merge:true}) would push joinedAt forward on every sign-in.
 */
async function upsertMember(uid: string, data: Record<string, unknown>) {
  const ref = db.doc(`members/${uid}`);
  const snap = await ref.get();
  await ref.set(snap.exists ? data : { ...data, joinedAt: FieldValue.serverTimestamp() }, { merge: true });
  // Nothing triggers on this write any more; see syncPublicProfile. The recount
  // is unconditional rather than create-only: one aggregate read is nothing at
  // guild scale, and it saves reasoning about which paths can add a member.
  //
  // Not sufficient on its own, though. ensureMember only runs for a user with
  // no role claim, so an established member never comes back through here, and
  // a roster that predates the counter would never be counted at all. The
  // scheduled sweep below is what actually seeds it.
  await recountMembers();
  await syncPublicProfile(uid);
}

// ----------------------------------------------------------- native auth ---

/**
 * Give a natively-authenticated user their member role and profile doc.
 *
 * Discord and Battle.net get this inside their sign-in functions, but Google
 * and email/password go straight to Firebase Auth and never touch a function —
 * so those users would end up with no role claim and no member doc, locked out
 * of the member area. The client calls this once whenever it sees a signed-in
 * user without a role, then refreshes the token to pick the claim up.
 *
 * Self-service by design: anyone who can sign in is a member. `member` only
 * grants reading your own profile and the event list.
 */
export const ensureMember = onCall(async (req) => {
  const uid = requireAuth(req);
  const role = await ensureRole(uid);
  const user = await auth.getUser(uid);
  const providers = user.providerData.map((p) => p.providerId);

  await upsertMember(uid, {
    displayName: user.displayName ?? user.email ?? "Member",
    email: user.email ?? null,
    role,
    ...(providers.length ? { providers: FieldValue.arrayUnion(...providers) } : {}),
  });

  return { role };
});

/**
 * The character a member counts as theirs: the main, out of however many they
 * have declared.
 *
 * Mirrors toRoster in src/lib/characters.ts. The roster, the public profile
 * and the request-to-join notice all show the main and only the main, so this
 * is the single place that decides which one that is. `characters` wins where
 * it exists; `character` is the pre-alts shape and is still honoured, so no
 * member had to be migrated ahead of the change.
 */
function mainCharacter(m: Record<string, unknown>): Record<string, unknown> | null {
  const list = Array.isArray(m.characters) ? (m.characters as Record<string, unknown>[]) : null;
  if (list && list.length) {
    const mainId = typeof m.mainId === "string" ? m.mainId : "";
    return list.find((c) => c?.id === mainId) ?? list[0];
  }
  const legacy = m.character;
  return legacy && typeof legacy === "object" ? (legacy as Record<string, unknown>) : null;
}

/**
 * Approve or deny an application, from the admin panel.
 *
 * This is where the decision actually lives. The Discord message links here
 * rather than carrying Approve/Deny buttons of its own: a Discord interaction
 * must be answered inside three seconds, and a cold start alone was eating
 * 2.55s of that. Here there is no deadline at all -- an officer can sit on an
 * application for a week and decide when they are ready.
 *
 * Officers and admins, not just admins: approving a member is the ordinary
 * business of running the guild, while changing somebody's rank is not.
 */
export const decideApplication = onCall(async (req) => {
  const officerUid = requireOfficer(req);
  const { uid, decision } = (req.data ?? {}) as { uid?: string; decision?: string };

  if (!uid || typeof uid !== "string") throw new HttpsError("invalid-argument", "Missing uid.");
  if (decision !== "approve" && decision !== "deny") {
    throw new HttpsError("invalid-argument", "Decision must be approve or deny.");
  }

  const ref = db.doc(`members/${uid}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError("not-found", "That account no longer exists.");

  const already = snap.get("applicationStatus");
  if (already === "approved" || already === "denied") {
    throw new HttpsError(
      "failed-precondition",
      `Already ${already} by ${String(snap.get("decidedByName") ?? "an officer")}.`,
    );
  }

  const me = await db.doc(`members/${officerUid}`).get();
  const stamp = {
    applicationStatus: decision === "approve" ? "approved" : "denied",
    decidedBy: officerUid,
    decidedByName: String(me.get("displayName") ?? "An officer"),
    decidedAt: FieldValue.serverTimestamp(),
  };

  if (decision === "approve") {
    const user = await auth.getUser(uid);
    await auth.setCustomUserClaims(uid, { ...user.customClaims, role: "member" });
    await ref.set({ ...stamp, role: "member" }, { merge: true });
    // A claim change has to bite now rather than in an hour, so the token is
    // revoked and they sign in again as a member.
    await auth.revokeRefreshTokens(uid);
  } else {
    // Denied applicants keep the applicant claim. Nothing is deleted: the
    // officers may still want to talk to them, though they come off the
    // public roster.
    await ref.set(stamp, { merge: true });
  }
  await syncPublicProfile(uid);

  console.log(`decideApplication: ${decision} ${uid} by ${officerUid}`);
  return { uid, decision };
});

// ------------------------------------------------- officer notifications ---

/** Where the join notice goes. Null until the bot is configured. */
function joinChannelTarget(): { url: string; headers: Record<string, string> } | null {
  const token = DISCORD_BOT_TOKEN.value();
  const channel = DISCORD_JOIN_CHANNEL_ID.value();
  if (!token || !channel) return null;
  return {
    url: `https://discord.com/api/v10/channels/${channel}/messages`,
    headers: { "Content-Type": "application/json", Authorization: `Bot ${token}` },
  };
}

/**
 * Tell the request-to-join channel that somebody has signed up on the site.
 *
 * Idempotent per member, and deliberately so: the wizard calls this the moment
 * an account is finished, and the half-hourly sweep picks up anyone who never
 * got that far -- a Discord or Google sign-in straight from /login, say. Both
 * routes run for the same person, so claiming the announcement and stamping it
 * happen in one transaction and only the first caller posts.
 *
 * The stamp is rolled back if the POST fails, so a Discord outage means the
 * next sweep tries again rather than losing the member in silence.
 */
async function postJoinAnnouncement(uid: string): Promise<boolean> {
  const target = joinChannelTarget();
  if (!target) return false;

  const ref = db.doc(`members/${uid}`);
  const member = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const m = snap.data() as Record<string, unknown>;
    if (m.announcedAt) return null;
    tx.update(ref, { announcedAt: FieldValue.serverTimestamp() });
    return m;
  });
  if (!member) return false;

  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const c = (mainCharacter(member) ?? {}) as Record<string, unknown>;
  const fields: { name: string; value: string; inline: boolean }[] = [];

  const charName = [str(c.firstName), str(c.lastName)].filter(Boolean).join(" ");
  fields.push({ name: "Character", value: charName || "Not declared yet", inline: true });

  const rolling = [str(c.race), str(c.className)].filter(Boolean).join(" ");
  if (rolling) {
    fields.push({
      name: "Rolling",
      value: str(c.spec) ? `${rolling} (${str(c.spec)})` : rolling,
      inline: true,
    });
  }

  const professions = Array.isArray(c.professions)
    ? c.professions.filter((x): x is string => typeof x === "string")
    : [];
  if (professions.length) {
    fields.push({ name: "Professions", value: professions.join(", "), inline: true });
  }

  const username = str(member.username);
  const displayName = str(member.displayName) || "Someone";
  const who = username
    ? `**${displayName}** · [@${username}](${SITE_URL.value()}/u/${username})`
    : `**${displayName}**`;

  try {
    const res = await fetch(target.url, {
      method: "POST",
      headers: target.headers,
      body: JSON.stringify({
        embeds: [
          {
            title: "Request to join",
            description: who,
            color: 0xe40b0b,
            fields,
            timestamp: new Date().toISOString(),
          },
        ],
        /*
         * A link button, not an interaction button, and that distinction is
         * the whole point.
         *
         * An interaction has to be answered within three seconds or Discord
         * tells the officer the application did not respond. A cold start
         * here measured 2.55s on its own, which left no room for the work --
         * and no room for a deferred acknowledgement either. Keeping an
         * instance warm would have fixed it at a standing monthly cost, to
         * buy a three-second deadline we never needed in the first place.
         *
         * Style 5 just opens a URL. No deadline, no signature exchange, no
         * endpoint to keep alive, and the decision is taken on a page that
         * already knows who the officer is.
         */
        components: [
          {
            type: 1,
            components: [
              {
                type: 2,
                style: 5,
                label: "Review this application",
                url: `${SITE_URL.value()}/admin/applicants`,
              },
            ],
          },
        ],
      }),
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  } catch (e) {
    // Let the sweep have another go rather than swallowing the member.
    await ref.update({ announcedAt: FieldValue.delete() });
    console.error("announceJoin: post failed", e instanceof Error ? e.message : e);
    return false;
  }

  console.log(`announceJoin: posted ${uid}`);
  return true;
}

/**
 * Called by the sign-up wizard once the account, and the character if they
 * gave one, is saved. Anyone signed in may call it, which is fine: it only
 * ever announces the caller, and only once, so the most a determined member
 * can do is send the message about themselves that was going to be sent.
 */
export const announceJoin = onCall(
  { secrets: [DISCORD_BOT_TOKEN] },
  async (req) => ({ sent: await postJoinAnnouncement(requireAuth(req)) }),
);

/**
 * Find the officer behind a Discord user id, or null.
 *
 * The member document's `role` is a display mirror, so the claim is read from
 * Auth instead -- the one place a role is authoritative. The lookup itself is
 * by `discord.id`, which means an officer has to have linked Discord to their
 * account before they can decide anything here. That is the point: the button
 * has to map to somebody this site already trusts, not merely to somebody
 * standing in the right Discord channel.
 */
async function officerByDiscordId(discordId: string | undefined) {
  if (!discordId) return null;
  const snap = await db.collection("members").where("discord.id", "==", discordId).limit(1).get();
  if (snap.empty) return null;

  const uid = snap.docs[0].id;
  const user = await auth.getUser(uid).catch(() => null);
  const role = user?.customClaims?.role as Role | undefined;
  if (role !== "officer" && role !== "admin") return null;

  return { uid, name: String(snap.docs[0].get("displayName") ?? "An officer") };
}

/**
 * The Approve/Deny buttons on a request-to-join message.
 *
 * Set as the application's Interactions Endpoint URL in the Discord Developer
 * Portal. Discord verifies the endpoint by sending a signed PING before it
 * will accept the URL at all, which is why that case is handled first.
 *
 * Every request is Ed25519-verified before anything is read from the body.
 * This URL is public and unguessable only by obscurity, so an unverified
 * request is not a request from Discord and is refused outright.
 */
export const discordInteractions = onRequest(
  { secrets: [DISCORD_BOT_TOKEN], invoker: "public" },
  async (req, res) => {
    const verified = verifyDiscordSignature(
      DISCORD_PUBLIC_KEY.value(),
      req.rawBody,
      req.get("X-Signature-Ed25519") ?? "",
      req.get("X-Signature-Timestamp") ?? "",
    );
    if (!verified) {
      res.status(401).send("invalid request signature");
      return;
    }

    const body = (req.body ?? {}) as {
      type?: number;
      application_id?: string;
      token?: string;
      data?: { custom_id?: string };
      member?: { user?: { id?: string } };
      message?: { embeds?: Record<string, unknown>[] };
    };

    if (body.type === PING) {
      res.json({ type: PONG });
      return;
    }
    if (body.type !== MESSAGE_COMPONENT) {
      res.status(400).send("unsupported interaction");
      return;
    }

    const [ns, action, uid] = String(body.data?.custom_id ?? "").split(":");
    if (ns !== "join" || !uid || (action !== "approve" && action !== "deny")) {
      res.status(400).send("unknown component");
      return;
    }

    /*
     * Answer first, work second.
     *
     * Everything below here touches Firestore and Auth, and on a cold start
     * that is well past the three seconds Discord allows before it gives up
     * and tells the officer the application did not respond. A deferred
     * acknowledgement stops that clock without changing the message; the
     * outcome is sent afterwards through the follow-up webhook.
     *
     * The handler deliberately does not return until that follow-up is sent:
     * the function keeps its CPU for as long as the promise is unresolved,
     * and returning early would risk the instance being frozen mid-write.
     */
    res.json({ type: DEFERRED_UPDATE });

    const api = `https://discord.com/api/v10/webhooks/${body.application_id}/${body.token}`;
    const followUp = async (payload: Record<string, unknown>, original: boolean) => {
      const url = original ? `${api}/messages/@original` : api;
      const r = await fetch(url, {
        method: original ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!r.ok) console.error("discordInteractions: follow-up failed", r.status, await r.text());
    };
    /** Only the clicker sees this, and the message keeps its buttons. */
    const refuse = (content: string) => followUp({ content, flags: EPHEMERAL }, false);

    try {
      const officer = await officerByDiscordId(body.member?.user?.id);
      if (!officer) {
        await refuse(
          "That is not yours to decide. Officers only, and your Discord has to be linked to your Blood Oath account on the site.",
        );
        return;
      }

      const ref = db.doc(`members/${uid}`);
      const snap = await ref.get();
      if (!snap.exists) {
        await refuse("That account no longer exists.");
        return;
      }
      const already = snap.get("applicationStatus");
      if (already === "approved" || already === "denied") {
        await refuse(`Already ${already} by ${String(snap.get("decidedByName") ?? "an officer")}.`);
        return;
      }

      const decision = {
        applicationStatus: action === "approve" ? "approved" : "denied",
        decidedBy: officer.uid,
        decidedByName: officer.name,
        decidedAt: FieldValue.serverTimestamp(),
      };

      if (action === "approve") {
        const user = await auth.getUser(uid);
        await auth.setCustomUserClaims(uid, { ...user.customClaims, role: "member" });
        await ref.set({ ...decision, role: "member" }, { merge: true });
        // Same reasoning as setRole: a claim change has to bite now, not in an
        // hour, so the token is revoked and they sign in again as a member.
        await auth.revokeRefreshTokens(uid);
      } else {
        // Denied applicants keep the applicant claim. Nothing is deleted: the
        // officers may want to talk to them, and a deletion here would be a
        // destructive act triggered by one button press in a chat window.
        await ref.set(decision, { merge: true });
      }
      await syncPublicProfile(uid);

      /*
       * Edit the message in place rather than replying under it, so the
       * channel keeps one row per applicant and the buttons cannot be pressed
       * twice. The embed is echoed back with the outcome appended.
       */
      const embed = (body.message?.embeds?.[0] ?? {}) as Record<string, unknown>;
      const fields = Array.isArray(embed.fields) ? (embed.fields as unknown[]) : [];
      await followUp(
        {
          embeds: [
            {
              ...embed,
              color: action === "approve" ? 0x2e9e4f : 0x6b6b6b,
              fields: [
                ...fields,
                {
                  name: action === "approve" ? "Approved by" : "Denied by",
                  value: officer.name,
                  inline: false,
                },
              ],
            },
          ],
          components: [],
        },
        true,
      );
      console.log(`discordInteractions: ${action} ${uid} by ${officer.uid}`);
    } catch (e) {
      // The acknowledgement has already gone, so a failure here has to be
      // reported in the channel rather than as an HTTP status nobody sees.
      console.error("discordInteractions: failed", e instanceof Error ? e.message : e);
      await refuse("Something went wrong applying that. It has been logged; try again.").catch(() => {});
    }
  },
);

// ---------------------------------------------------------------- Discord ---

interface DiscordUser {
  id: string;
  username: string;
  global_name?: string | null;
  avatar: string | null;
}

/**
 * Discord sign-in. Firebase has no native Discord provider, so we exchange the
 * code here and mint a custom token for uid `discord:<id>`.
 */
export const discordSignIn = onCall(
  { secrets: [DISCORD_CLIENT_SECRET] },
  async (req) => {
    const { code, redirectUri } = readCode(req.data);

    const token = await exchangeCode({
      tokenUrl: DISCORD.tokenUrl,
      clientId: DISCORD_CLIENT_ID.value(),
      clientSecret: DISCORD_CLIENT_SECRET.value(),
      code,
      redirectUri,
    });

    const me = await getJson<DiscordUser>(DISCORD.userUrl, token.access_token);
    const uid = `discord:${me.id}`;
    const avatar = me.avatar
      ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png`
      : null;
    const displayName = me.global_name || me.username;

    await auth
      .updateUser(uid, { displayName })
      .catch(() => auth.createUser({ uid, displayName }));

    const role = await ensureRole(uid);

    await upsertMember(uid, {
      displayName,
      discord: { id: me.id, username: me.username, avatar },
      providers: FieldValue.arrayUnion("discord"),
      role,
    });

    return { token: await auth.createCustomToken(uid, { role }) };
  },
);


/**
 * Link Discord to the account the caller is already signed in with.
 *
 * Signing in *with* Discord records the identity as a side effect, but a member
 * who came in through Google, email or Battle.net had no way to attach theirs —
 * and the guild runs on Discord, so that is the one identity officers actually
 * need.
 */
export const linkDiscord = onCall(
  { secrets: [DISCORD_CLIENT_SECRET] },
  async (req) => {
    const uid = requireAuth(req);
    const { code, redirectUri } = readCode(req.data);

    const token = await exchangeCode({
      tokenUrl: DISCORD.tokenUrl,
      clientId: DISCORD_CLIENT_ID.value(),
      clientSecret: DISCORD_CLIENT_SECRET.value(),
      code,
      redirectUri,
    });

    const me = await getJson<DiscordUser>(DISCORD.userUrl, token.access_token);

    // One Discord account, one member — otherwise two members could claim the
    // same person and officers could not tell who is who.
    const clash = await db.collection("members").where("discord.id", "==", me.id).get();
    for (const d of clash.docs) {
      if (d.id !== uid) {
        throw new HttpsError("already-exists", "That Discord account is already linked to another member.");
      }
    }

    await upsertMember(uid, {
      discord: {
        id: me.id,
        username: me.username,
        avatar: me.avatar ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png` : null,
      },
      providers: FieldValue.arrayUnion("discord"),
    });

    return { username: me.global_name || me.username };
  },
);


/**
 * Detach a linked identity from the caller's own account.
 *
 * Refuses to unlink the provider the account signs in *with*: uid
 * `discord:123` has no password and no other credential, so dropping its
 * Discord link would lock the member out of their own profile permanently.
 */
export const unlinkProvider = onCall(async (req) => {
  const uid = requireAuth(req);
  const { provider } = (req.data ?? {}) as { provider?: string };

  const LINKABLE = ["discord", "battlenet", "twitch"] as const;
  type Linkable = (typeof LINKABLE)[number];
  if (typeof provider !== "string" || !LINKABLE.includes(provider as Linkable)) {
    throw new HttpsError("invalid-argument", "Unknown provider.");
  }
  const which: Linkable = provider as Linkable;
  const LABEL: Record<Linkable, string> = { discord: "Discord", battlenet: "Battle.net", twitch: "Twitch" };

  if (uid.startsWith(`${which}:`)) {
    throw new HttpsError(
      "failed-precondition",
      `You signed in with ${LABEL[which]}, so it cannot be unlinked. It is how you get in.`,
    );
  }

  /*
   * Never leave an account with no way back into it.
   *
   * Checked on the server as well as in the UI, because the UI's count is only
   * as good as the snapshot it rendered from — two tabs, or a stale page, and a
   * member could unlink their way out of their own account with no password, no
   * email and no recovery.
   *
   * A method is a real Firebase credential (google.com, password) or a
   * custom-token identity we can still mint from (the other of discord /
   * battlenet).
   */
  const user = await auth.getUser(uid);
  const member = await db.doc(`members/${uid}`).get();
  const others = LINKABLE.filter((p) => p !== which).filter((p) => member.get(p));
  const remaining = user.providerData.length + others.length;

  if (remaining < 1) {
    throw new HttpsError(
      "failed-precondition",
      "That's your only way to sign in. Add a password or link Google first, then unlink this.",
    );
  }

  await db.doc(`members/${uid}`).set(
    { [which]: FieldValue.delete(), providers: FieldValue.arrayRemove(which) },
    { merge: true },
  );

  // Imported characters belong to the Battle.net account, not the member.
  if (which === "battlenet") {
    const chars = await db.collection(`members/${uid}/characters`).get();
    const batch = db.batch();
    chars.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }

  return { provider: which, unlinked: true };
});


// ----------------------------------------------------------- usernames ---

/**
 * Claim or change a username.
 *
 * Has to be a transaction on `usernames/{lowercase}`: two people submitting the
 * same name at once would otherwise both read "free" and both write. The old
 * entry is released in the same transaction, so a rename can never leave a name
 * orphaned and permanently unclaimable.
 */
export const setUsername = onCall(async (req) => {
  const uid = requireAuth(req);
  const { username } = (req.data ?? {}) as { username?: unknown };

  const check = validateUsername(username);
  if (!check.ok) throw new HttpsError("invalid-argument", check.reason!);

  const wanted = String(username).trim();
  const key = check.normalised!;
  const memberRef = db.doc(`members/${uid}`);
  const nameRef = db.doc(`usernames/${key}`);

  await db.runTransaction(async (tx) => {
    const [held, member] = await Promise.all([tx.get(nameRef), tx.get(memberRef)]);

    if (held.exists && held.get("uid") !== uid) {
      throw new HttpsError("already-exists", "That username is taken.");
    }

    const previous = member.get("usernameKey") as string | undefined;
    if (previous && previous !== key) tx.delete(db.doc(`usernames/${previous}`));

    tx.set(nameRef, { uid, username: wanted, claimedAt: FieldValue.serverTimestamp() });
    tx.set(memberRef, { username: wanted, usernameKey: key }, { merge: true });
  });

  // A first claim is what makes a member publishable at all, so this is where a
  // public profile comes into existence as well as where it changes.
  await syncPublicProfile(uid);
  return { username: wanted };
});

// -------------------------------------------------------------- Twitch ---

interface TwitchUser {
  id: string;
  login: string;
  display_name: string;
  email?: string;
  profile_image_url?: string;
}

/** Helix wants the Client-Id header as well as the bearer token. */
async function twitchMe(accessToken: string): Promise<TwitchUser> {
  const res = await fetch(TWITCH.userUrl, {
    headers: { Authorization: `Bearer ${accessToken}`, "Client-Id": TWITCH_CLIENT_ID.value() },
  });
  if (!res.ok) {
    console.error("twitch users failed", res.status);
    throw new HttpsError("unavailable", `Twitch request failed (${res.status}).`);
  }
  const body = (await res.json()) as { data?: TwitchUser[] };
  const me = body.data?.[0];
  if (!me) throw new HttpsError("unavailable", "Twitch returned no user.");
  return me;
}

const twitchToken = (code: string, redirectUri: string) =>
  exchangeCode({
    tokenUrl: TWITCH.tokenUrl,
    clientId: TWITCH_CLIENT_ID.value(),
    clientSecret: TWITCH_CLIENT_SECRET.value(),
    code,
    redirectUri,
  });

/** Twitch sign-in, same custom-token shape as Discord and Battle.net. */
export const twitchSignIn = onCall({ secrets: [TWITCH_CLIENT_SECRET] }, async (req) => {
  const { code, redirectUri } = readCode(req.data);
  const token = await twitchToken(code, redirectUri);
  const me = await twitchMe(token.access_token);

  const uid = `twitch:${me.id}`;
  const displayName = me.display_name || me.login;

  await auth.updateUser(uid, { displayName }).catch(() => auth.createUser({ uid, displayName }));
  const role = await ensureRole(uid);

  await upsertMember(uid, {
    displayName,
    twitch: { id: me.id, login: me.login, avatar: me.profile_image_url ?? null },
    providers: FieldValue.arrayUnion("twitch"),
    role,
  });

  return { token: await auth.createCustomToken(uid, { role }) };
});

/** Link Twitch to an account that already exists. */
export const linkTwitch = onCall({ secrets: [TWITCH_CLIENT_SECRET] }, async (req) => {
  const uid = requireAuth(req);
  const { code, redirectUri } = readCode(req.data);
  const token = await twitchToken(code, redirectUri);
  const me = await twitchMe(token.access_token);

  const clash = await db.collection("members").where("twitch.id", "==", me.id).get();
  for (const d of clash.docs) {
    if (d.id !== uid) throw new HttpsError("already-exists", "That Twitch account is already linked to another member.");
  }

  await upsertMember(uid, {
    twitch: { id: me.id, login: me.login, avatar: me.profile_image_url ?? null },
    providers: FieldValue.arrayUnion("twitch"),
  });

  return { login: me.login };
});

// -------------------------------------------------------------- Battle.net ---

/**
 * Battle.net sign-in. Doubles as the account link: the same OAuth round trip
 * both authenticates the member and records their BattleTag, so nobody has to
 * link a second time before importing characters.
 *
 * Blizzard issues no refresh tokens and access tokens last 24h, so the token
 * is used here and discarded — it is never persisted or sent to the client.
 */
export const battlenetSignIn = onCall(
  { secrets: [BATTLENET_CLIENT_SECRET] },
  async (req) => {
    const { code, redirectUri } = readCode(req.data);

    const token = await exchangeCode({
      tokenUrl: BATTLENET.tokenUrl,
      clientId: BATTLENET_CLIENT_ID.value(),
      clientSecret: BATTLENET_CLIENT_SECRET.value(),
      code,
      redirectUri,
    });

    const me = await userInfo(token.access_token);
    const uid = `battlenet:${me.sub}`;

    await auth
      .updateUser(uid, { displayName: me.battletag })
      .catch(() => auth.createUser({ uid, displayName: me.battletag }));

    const role = await ensureRole(uid);

    await upsertMember(uid, {
      displayName: me.battletag,
      battlenet: { id: me.sub, battletag: me.battletag, linkedAt: FieldValue.serverTimestamp() },
      providers: FieldValue.arrayUnion("battlenet"),
      role,
    });

    return { token: await auth.createCustomToken(uid, { role }) };
  },
);

/**
 * Link Battle.net to the account the caller is *already* signed in with (for
 * members who came in through Discord, Google or email).
 */
export const linkBattlenet = onCall(
  { secrets: [BATTLENET_CLIENT_SECRET] },
  async (req) => {
    const uid = requireAuth(req);
    const { code, redirectUri } = readCode(req.data);

    const token = await exchangeCode({
      tokenUrl: BATTLENET.tokenUrl,
      clientId: BATTLENET_CLIENT_ID.value(),
      clientSecret: BATTLENET_CLIENT_SECRET.value(),
      code,
      redirectUri,
    });

    const me = await userInfo(token.access_token);

    // One BattleTag, one member. Otherwise two accounts could claim the same
    // roster and character sync would fight over the same documents.
    const clash = await db.collection("members").where("battlenet.id", "==", me.sub).get();
    for (const doc of clash.docs) {
      if (doc.id !== uid) {
        throw new HttpsError("already-exists", "That Battle.net account is already linked to another member.");
      }
    }

    await db.doc(`members/${uid}`).set(
      {
        battlenet: { id: me.sub, battletag: me.battletag, linkedAt: FieldValue.serverTimestamp() },
        providers: FieldValue.arrayUnion("battlenet"),
      },
      { merge: true },
    );

    return { battletag: me.battletag };
  },
);

/**
 * Import the caller's WoW characters.
 *
 * Needs a fresh authorization code because Blizzard tokens are not refreshable,
 * so this is always user-initiated from a "Sync characters" button. The
 * namespace comes from site/settings.wowNamespace; until that is confirmed for
 * Forever the call reports back that sync is not available yet rather than
 * silently importing somebody's retail roster.
 */
export const syncCharacters = onCall(
  { secrets: [BATTLENET_CLIENT_SECRET] },
  async (req) => {
    const uid = requireAuth(req);
    const { code, redirectUri } = readCode(req.data);

    const settings = await db.doc("site/settings").get();
    const namespace = settings.get("wowNamespace") as string | undefined;
    const region = ((settings.get("wowRegion") as Region | undefined) ?? DEFAULT_REGION) as Region;

    if (!namespace) {
      return {
        status: "unavailable" as const,
        message: "Character sync is not switched on yet. The Forever profile namespace is still unconfirmed.",
      };
    }

    const token = await exchangeCode({
      tokenUrl: BATTLENET.tokenUrl,
      clientId: BATTLENET_CLIENT_ID.value(),
      clientSecret: BATTLENET_CLIENT_SECRET.value(),
      code,
      redirectUri,
    });

    const characters = await accountCharacters(token.access_token, region, namespace);
    if (!characters) {
      return { status: "unavailable" as const, message: `No profile data for namespace ${namespace}-${region}.` };
    }

    const syncedAt = FieldValue.serverTimestamp();
    const col = db.collection(`members/${uid}/characters`);
    const batch = db.batch();
    for (const c of characters) {
      batch.set(col.doc(String(c.id)), toStored(c, region, namespace, syncedAt), { merge: true });
    }
    // Drop characters that are gone (deleted, or transferred off the flavour).
    const seen = new Set(characters.map((c) => String(c.id)));
    const existing = await col.get();
    for (const doc of existing.docs) if (!seen.has(doc.id)) batch.delete(doc.ref);

    await batch.commit();
    return { status: "ok" as const, imported: characters.length };
  },
);

/**
 * Answers the open question: which profile namespace actually holds Forever
 * characters? Tries every candidate against a real token and reports what came
 * back. Admin-only, and it writes nothing — run it once with a Forever account,
 * then put the winner in site/settings.wowNamespace.
 */
export const probeNamespaces = onCall(
  { secrets: [BATTLENET_CLIENT_SECRET] },
  async (req) => {
    requireAdmin(req);
    const { code, redirectUri } = readCode(req.data);

    const token = await exchangeCode({
      tokenUrl: BATTLENET.tokenUrl,
      clientId: BATTLENET_CLIENT_ID.value(),
      clientSecret: BATTLENET_CLIENT_SECRET.value(),
      code,
      redirectUri,
    });

    const region = ((req.data as { region?: Region })?.region ?? DEFAULT_REGION) as Region;
    if (!REGIONS.includes(region)) throw new HttpsError("invalid-argument", "Unknown region.");

    const results: { namespace: string; characters: number; sample: string[]; realms: string[] }[] = [];
    for (const ns of CANDIDATE_NAMESPACES) {
      const chars = await accountCharacters(token.access_token, region, ns);
      if (chars) {
        results.push({
          namespace: `${ns}-${region}`,
          characters: chars.length,
          // Realm is the tell. Blizzard may surface a new flavour's characters
          // under an existing namespace rather than minting one, so the realm
          // name is what actually identifies which game they belong to.
          sample: chars
            .slice(0, 6)
            .map((c) => `${c.name} ${c.level} · ${localised(c.realm?.name) || c.realm?.slug || "?"}`),
          realms: [...new Set(chars.map((c) => localised(c.realm?.name) || c.realm?.slug || "?"))],
        });
      }
    }
    return { region, results };
  },
);


// ------------------------------------------------------- Forever API watch ---

/**
 * Has Blizzard exposed Forever through the API yet?
 *
 * Character import is blocked until they do, and the Profile API cannot answer
 * this on a schedule because it is user-scoped. The Game Data realm index can:
 * it runs on client credentials, so this checks unattended and records what it
 * finds at site/apiWatch, which the site and admin panel can read.
 *
 * Two known-good namespaces are probed alongside the candidates as controls. A
 * negative result only means something if they came back positive.
 */
async function checkForeverNamespace(): Promise<{
  detected: RealmProbe | null;
  controlsHealthy: boolean;
  probes: RealmProbe[];
}> {
  const token = await clientToken(BATTLENET_CLIENT_ID.value(), BATTLENET_CLIENT_SECRET.value());
  const region = DEFAULT_REGION;

  const probes: RealmProbe[] = [];
  for (const ns of DYNAMIC_CANDIDATES) probes.push(await realmIndex(token, ns, region));

  const controlsHealthy = probes.some((p) => !FOREVER_CANDIDATES.has(p.namespace.replace(`-${region}`, "")) && p.exists);
  const detected = probes.find((p) => FOREVER_CANDIDATES.has(p.namespace.replace(`-${region}`, "")) && p.exists) ?? null;

  await db.doc("site/apiWatch").set(
    {
      checkedAt: FieldValue.serverTimestamp(),
      controlsHealthy,
      foreverAvailable: Boolean(detected),
      ...(detected ? { foreverNamespace: detected.namespace, foreverRealms: detected.sample } : {}),
      probes: probes.map((p) => ({ namespace: p.namespace, exists: p.exists, realms: p.realms })),
    },
    { merge: true },
  );

  if (detected) {
    // Loud on purpose: this is the event the whole character-import feature
    // has been waiting on, and it should be obvious in the logs.
    console.log(`FOREVER NAMESPACE DETECTED: ${detected.namespace} (${detected.realms} realms)`);
  } else if (!controlsHealthy) {
    console.error("apiWatch: control namespaces empty too, so credentials or Game Data API may be broken");
  }

  return { detected, controlsHealthy, probes };
}

/** Every six hours. Cloud Scheduler's free tier covers this comfortably. */
export const watchForeverApi = onSchedule(
  { schedule: "0 */6 * * *", timeZone: "Etc/UTC", secrets: [BATTLENET_CLIENT_SECRET] },
  async () => {
    await checkForeverNamespace();
  },
);

/** Same check, on demand, for when you do not want to wait six hours. */
export const checkForeverApi = onCall({ secrets: [BATTLENET_CLIENT_SECRET] }, async (req) => {
  requireAdmin(req);
  return await checkForeverNamespace();
});


// ---------------------------------------------------------- blue posts ---

/**
 * Mirror Blizzard's official WoW: Forever posts into Firestore.
 *
 * Stored rather than fetched from the browser for three reasons: the forums
 * send no CORS headers, it keeps one scheduled request in place of one per
 * visitor, and the site still has something to show if the forums are down.
 * Records are replaced, never appended, so an edited post updates in place.
 */
async function syncBlue(): Promise<{ count: number; pruned: number; newest: string | null }> {
  const posts = await fetchBluePosts();
  if (!posts.length) {
    console.warn("blueposts: search returned nothing, so category slug or group names may have changed");
    return { count: 0, pruned: 0, newest: null };
  }

  const batch = db.batch();
  for (const p of posts) {
    batch.set(db.doc(`blueposts/${p.id}`), { ...p, syncedAt: FieldValue.serverTimestamp() }, { merge: true });
  }

  /*
   * Prune inside the window the search covers.
   *
   * Writing without deleting leaves anything the feed stops returning stuck on
   * the page forever — a post Blizzard deleted, or one a later filter rejects.
   * A stale "77 posts were merged into an existing topic" notice sat on the
   * front page until this existed.
   *
   * Only documents newer than the oldest post in this batch are eligible, so
   * genuine older history is never touched just because it has scrolled out of
   * the search results.
   */
  const oldest = posts.reduce((m, p) => (p.createdAt < m ? p.createdAt : m), posts[0].createdAt);
  const keep = new Set(posts.map((p) => p.id));
  const existing = await db.collection("blueposts").where("createdAt", ">=", oldest).get();
  let pruned = 0;
  for (const d of existing.docs) {
    if (!keep.has(d.id)) {
      batch.delete(d.ref);
      pruned++;
    }
  }

  await batch.commit();

  return { count: posts.length, pruned, newest: posts[0]?.createdAt ?? null };
}

/** Every 30 minutes. Blizzard post a few times a week; this is politely often. */
export const syncBluePostsScheduled = onSchedule(
  { schedule: "*/30 * * * *", timeZone: "Etc/UTC", secrets: [DISCORD_BOT_TOKEN] },
  async () => {
  const r = await syncBlue();
  console.log(`blueposts: synced ${r.count}, pruned ${r.pruned}, newest ${r.newest}`);

  /*
   * Derived state, swept by a job that is already running every half hour.
   *
   * site/stats is written whenever a member is created or deleted, which covers
   * the future but not the past: the roster that existed before the counter was
   * written has no create event coming, so without this the strip would read
   * zero forever. It also repairs the count if any write path is ever missed.
   */
  await recountMembers();

  /*
   * And re-publish every member's public profile. syncPublicProfile fires on
   * the actions that change a member, which is enough going forward but leaves
   * anyone who has not touched their profile since the mirror last changed
   * shape. The roster reads these documents, so a stale one is a missing row.
   */
  const members = await db.collection("members").get();
  for (const doc of members.docs) await syncPublicProfile(doc.id);
  console.log(`publicProfiles: swept ${members.size}`);

  /*
   * Backstop for the join notification. The wizard announces somebody the
   * moment they finish, but a Discord or Google sign-in straight from /login
   * never goes through it, and a failed post un-stamps whoever it was for.
   * Both land here within the half hour.
   */
  let announced = 0;
  for (const doc of members.docs) {
    if (doc.get("announcedAt")) continue;
    if (await postJoinAnnouncement(doc.id)) announced += 1;
  }
  if (announced) console.log(`announceJoin: swept ${announced}`);
});

/** Same sync on demand, for officers who don't want to wait half an hour. */
export const syncBluePosts = onCall(async (req) => {
  const uid = requireAuth(req);
  const role = req.auth?.token.role;
  if (role !== "officer" && role !== "admin") throw new HttpsError("permission-denied", "Officers only.");
  const r = await syncBlue();
  console.log(`blueposts: manual sync by ${uid}: ${r.count}`);
  return r;
});


// ------------------------------------------------------ public profiles ---

/**
 * Copy the shareable parts of a member into `publicProfiles/{uid}`.
 *
 * `members/{uid}` is private to the owner and officers, and Firestore rules
 * cannot hide individual fields — a read is all-or-nothing. So a public profile
 * needs a separate document holding only what is safe to show, written by the
 * server so a member cannot put something private in it or claim somebody
 * else's username.
 *
 * Deliberately excluded: email, availability, timezone, the identity links, and
 * anything else a member might not expect strangers to see. Availability is
 * guild business and stays behind the sign-in.
 *
 * This was originally an onDocumentWritten trigger, which is the tidier design:
 * it cannot be bypassed, and it self-heals if a member doc is edited straight
 * from the console. It is a plain function instead because a Firestore trigger
 * runs through Eventarc, and Eventarc would not accept a trigger owned by this
 * project's runtime service account — `eventarc.events.receiveEvent` denied,
 * across three deploys and a role grant. Calling this from the few places that
 * write a mirrored field costs nothing and keeps Eventarc, Pub/Sub and their
 * IAM surface out of the project altogether. The price is that every writer of
 * a mirrored field has to remember the call, so keep this list honest:
 *
 *   upsertMember   displayName, photoURL, joinedAt
 *   updateProfile  displayName, photoURL
 *   setUsername    username
 *   setRole        role
 *   deleteAccount  removes the document outright
 */
async function syncPublicProfile(uid: string) {
  const ref = db.doc(`publicProfiles/${uid}`);
  try {
    const snap = await db.doc(`members/${uid}`).get();
    if (!snap.exists) {
      await ref.delete();
      return;
    }

    const m = snap.data()!;

    /*
     * A denied applicant comes off the public roster. They keep their account
     * and their own profile -- nothing is deleted, the officers may still want
     * to talk to them -- but the roster is a list of the guild, and somebody
     * the guild turned down is not on it.
     */
    if (m.applicationStatus === "denied") {
      await ref.delete();
      return;
    }

    /*
     * The declared character, which is what the guild roster lists. Published
     * on purpose: a race, class, spec and profession list is exactly what a
     * roster is for, and the member entered it to be seen by the guild. The
     * private fields stay private -- no email, no availability, no timezone,
     * no identity links.
     */
    const publish = (raw: unknown, id: string) => {
      const c = (raw ?? {}) as Record<string, unknown>;
      if (!c.firstName) return null;
      return {
        id,
        firstName: String(c.firstName),
        lastName: typeof c.lastName === "string" ? c.lastName : "",
        race: typeof c.race === "string" ? c.race : "",
        gender: c.gender === "female" ? "female" : "male",
        className: typeof c.className === "string" ? c.className : "",
        spec: typeof c.spec === "string" ? c.spec : "",
        professions: Array.isArray(c.professions) ? c.professions.filter((x) => typeof x === "string") : [],
        // Comes from the Battle.net import once Forever exposes one; nobody
        // is levelling anything before launch.
        level: typeof c.level === "number" ? c.level : null,
      };
    };

    /*
     * Every declared character, not only the main: the roster lists alts too,
     * marked as such and attributed to the main they belong to. The main is
     * named by mainId rather than by position, so reordering the list cannot
     * silently promote somebody's bank alt.
     */
    const declared = Array.isArray(m.characters) ? (m.characters as Record<string, unknown>[]) : [];
    const characters = declared
      .map((c, i) => publish(c, typeof c?.id === "string" ? c.id : `legacy-${i}`))
      .filter((c): c is NonNullable<typeof c> => c !== null);

    const main = mainCharacter(m);
    const mainId =
      characters.find((c) => c.id === (typeof m.mainId === "string" ? m.mainId : ""))?.id ??
      characters[0]?.id ??
      "main";

    // Kept so anything reading the old single field still sees the main.
    const character = characters.length
      ? (characters.find((c) => c.id === mainId) ?? characters[0])
      : publish(main, "main");

    /*
     * A username is no longer the price of appearing. It used to be the only
     * gate, which would have left the roster empty -- neither founding member
     * has claimed one. A member is published once they have a handle to be
     * found by or a character to be listed as.
     */
    if (!m.username && !character) {
      await ref.delete();
      return;
    }

    // A member whose only record is the pre-alts single field still gets a
    // one-entry list, so the roster has one shape to read rather than two.
    const roster = characters.length ? characters : character ? [character] : [];

    await ref.set(
      {
        uid,
        username: m.username ?? null,
        usernameKey: m.usernameKey ?? (m.username ? String(m.username).toLowerCase() : null),
        displayName: m.displayName ?? m.username ?? "Unnamed",
        photoURL: m.photoURL ?? null,
        role: m.role ?? "applicant",
        // The guild's own name for the rank, when one has been assigned.
        // The roster falls back to the tier's default label without it.
        rankName: typeof m.rankName === "string" ? m.rankName : null,
        joinedAt: m.joinedAt ?? null,
        character,
        characters: roster,
        mainId,
      },
      { merge: true },
    );
  } catch (e) {
    // A stale public page is not worth failing the action that caused it.
    console.warn("syncPublicProfile:", uid, (e as Error)?.message);
  }
}

/**
 * Recount the roster into `site/stats`.
 *
 * An aggregate count rather than an incrementing counter: a missed or retried
 * write would leave an increment permanently wrong, and at guild scale the exact
 * count costs a single billed read. The status strip reads this instead of a
 * number an officer has to remember to bump.
 */
async function recountMembers() {
  try {
    const snap = await db.collection("members").count().get();
    await db.doc("site/stats").set(
      { members: snap.data().count, countedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
  } catch (e) {
    console.warn("recountMembers:", (e as Error)?.message);
  }
}

/**
 * Change the two profile fields a member owns outright.
 *
 * A callable rather than a direct Firestore write because both are mirrored to
 * the public profile, and with no trigger to catch it the mirror has to happen
 * where the write happens. The security rules deny members these two fields for
 * the same reason; the Admin SDK here bypasses them.
 */
export const updateProfile = onCall(async (req) => {
  const uid = requireAuth(req);
  const { displayName, photoURL } = (req.data ?? {}) as { displayName?: unknown; photoURL?: unknown };
  const patch: Record<string, unknown> = {};

  if (displayName !== undefined) {
    const name = String(displayName).trim();
    if (name.length < 2 || name.length > 40) {
      throw new HttpsError("invalid-argument", "Display names run from 2 to 40 characters.");
    }
    patch.displayName = name;
  }

  if (photoURL !== undefined) {
    if (photoURL === null) {
      patch.photoURL = null;
    } else {
      const url = String(photoURL);
      /*
       * Either a bundled preset or this member's own upload. Checked because the
       * value now renders on a public page, and an unchecked field would let
       * somebody point it at any URL anywhere — hotlinking at best, and at worst
       * serving something else entirely as a guild member's face.
       */
      const preset = url.startsWith("/assets/");
      const own =
        url.startsWith("https://firebasestorage.googleapis.com/") &&
        url.includes(encodeURIComponent(`members/${uid}/`));
      if (!preset && !own) throw new HttpsError("invalid-argument", "That is not a picture you uploaded.");
      patch.photoURL = url;
    }
  }

  if (!Object.keys(patch).length) throw new HttpsError("invalid-argument", "Nothing to change.");

  await db.doc(`members/${uid}`).set(patch, { merge: true });

  /*
   * Keep the auth profile in step with the member document.
   *
   * They had drifted: the header reads the member doc and the account chip
   * reads the auth user, so renaming yourself showed two different names on
   * the same page. The auth record is also what a provider hands back and what
   * some emails use, so it is not a copy that can be left stale.
   */
  const authPatch: { displayName?: string; photoURL?: string | null } = {};
  if (typeof patch.displayName === "string") authPatch.displayName = patch.displayName;
  // A preset path like /assets/... is not a URL the auth record accepts, so
  // only real uploads and removals go through to it.
  if ("photoURL" in patch) {
    const url = patch.photoURL;
    if (url === null || (typeof url === "string" && /^https?:\/\//.test(url))) {
      authPatch.photoURL = (url as string | null) ?? null;
    }
  }
  if (Object.keys(authPatch).length) {
    await auth.updateUser(uid, authPatch).catch((e) => console.warn("updateProfile: auth", e?.message));
  }

  await syncPublicProfile(uid);
  return patch;
});

// --------------------------------------------------------------- account ---

/**
 * Delete the caller's own account, everything attached to it, and the auth user.
 *
 * Members could previously unlink every identity but never actually leave. The
 * order matters: release the username first so it becomes available again even
 * if a later step fails, and delete the auth user last so a partial failure
 * leaves an account that can still sign in and retry rather than an orphaned
 * pile of documents nobody can reach.
 */
/**
 * Everything an account leaves behind, removed in one place.
 *
 * Shared by the member deleting their own account and by an admin removing
 * somebody else's, so the two can never clean up different things -- the way
 * they would if the admin path were written separately and then quietly
 * missed the username reservation or the uploaded avatar.
 */
async function purgeAccount(uid: string) {
  const memberRef = db.doc(`members/${uid}`);
  const member = await memberRef.get();

  const key = member.get("usernameKey") as string | undefined;
  if (key) await db.doc(`usernames/${key}`).delete().catch(() => {});

  const characters = await db.collection(`members/${uid}/characters`).get();
  const batch = db.batch();
  characters.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(memberRef);
  batch.delete(db.doc(`publicProfiles/${uid}`));
  await batch.commit();

  // Uploaded avatars live under members/<uid>/ in Storage.
  await getStorage()
    .bucket()
    .deleteFiles({ prefix: `members/${uid}/` })
    .catch((e) => console.warn("purgeAccount: storage cleanup", e?.message));

  await auth.deleteUser(uid).catch((e) => console.warn("purgeAccount: auth", e?.message));
  await recountMembers();
}

/**
 * Remove somebody else's account. Admins only, and irreversible.
 *
 * Refuses to delete the caller: self-deletion goes through deleteAccount,
 * which is the member's own decision, and routing it through here would let
 * the last admin remove themselves from a project with no way back in.
 */
export const removeMember = onCall(async (req) => {
  const callerUid = requireAdmin(req);
  const { uid } = (req.data ?? {}) as { uid?: string };
  if (!uid || typeof uid !== "string") throw new HttpsError("invalid-argument", "Missing uid.");
  if (uid === callerUid) {
    throw new HttpsError("failed-precondition", "Delete your own account from your profile instead.");
  }

  await purgeAccount(uid);
  console.log(`removeMember: ${uid} removed by ${callerUid}`);
  return { removed: uid };
});

export const deleteAccount = onCall(async (req) => {
  const uid = requireAuth(req);
  await purgeAccount(uid);
  return { deleted: true };
});

// ------------------------------------------------------------------ roles ---

/**
 * Bootstrap the very first admin, so a fresh project never needs a downloaded
 * service-account key just to get started.
 *
 * Three guards, all server-side: the caller's email must match
 * BOOTSTRAP_ADMIN_EMAIL, that email must be verified by the provider (so this
 * only works through Google or a verified email/password account, never
 * through Discord or Battle.net where we get no trustworthy email), and the
 * claim is taken in a transaction that flips site/bootstrap.adminClaimed — so
 * it can only ever succeed once.
 */
export const claimFirstAdmin = onCall(async (req) => {
  const uid = requireAuth(req);
  const ref = db.doc("site/bootstrap");

  /*
   * The latch is checked before anything about the caller, on purpose.
   *
   * The public `adminClaimed` flag was added after the first admin had already
   * been claimed on this project, so the latch can be set while the flag is
   * missing — and then every member is shown a prompt that cannot possibly
   * succeed. Checking identity first meant the wrong account got "you cannot
   * claim admin" and the flag was never repaired, because the only account that
   * could repair it was the one that would never click the button.
   *
   * Reading first lets whoever clicks it backfill the flag for everyone.
   */
  const latch = await ref.get();
  if (latch.exists && latch.get("adminClaimed") === true) {
    await db.doc("site/settings").set({ adminClaimed: true }, { merge: true });
    throw new HttpsError("failed-precondition", "Admin has already been claimed.");
  }

  const expected = BOOTSTRAP_ADMIN_EMAIL.value().trim().toLowerCase();
  const callerEmail = String(req.auth?.token.email ?? "").toLowerCase();

  if (!expected) throw new HttpsError("failed-precondition", "No bootstrap admin is configured.");
  if (!req.auth?.token.email_verified) {
    throw new HttpsError("permission-denied", "Sign in with a verified email address first.");
  }
  if (callerEmail !== expected) throw new HttpsError("permission-denied", "That account cannot claim admin.");

  // Re-checked inside a transaction so two simultaneous claims cannot both win.
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists && snap.get("adminClaimed") === true) {
      throw new HttpsError("failed-precondition", "Admin has already been claimed.");
    }
    tx.set(ref, { adminClaimed: true, claimedBy: uid, claimedAt: FieldValue.serverTimestamp() }, { merge: true });
  });

  const user = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, { ...user.customClaims, role: "admin" });
  await db.doc(`members/${uid}`).set({ role: "admin" }, { merge: true });
  // Mirrored into world-readable settings so the client can hide the claim
  // prompt. site/bootstrap is admin-only, so members could not otherwise tell
  // that the offer is already gone, and every one of them saw the card.
  await db.doc("site/settings").set({ adminClaimed: true }, { merge: true });

  // Deliberately no revokeRefreshTokens here. It would invalidate the caller's
  // own session, signing them out the instant they claimed admin. The client
  // force-refreshes its ID token straight after this returns, which picks the
  // new claim up without a round trip through the login screen.

  return { uid, role: "admin" as const };
});

/** Admin-only role changes. This is the only writer of the role claim. */
/**
 * Put a member on a guild rank.
 *
 * Two things are being set at once and they are not the same thing. The rank
 * is what the guild calls someone -- Raider, Trial, Guild Master -- and is
 * editable in the admin panel. The claim is one of four fixed strings that
 * the security rules compare against literally. A rank carries a `tier`
 * naming which claim it grants, so the names can change freely without any
 * of the access control moving underneath them.
 *
 * The rank name is mirrored onto the member for display only. The claim is
 * the only thing that grants anything, here as everywhere else.
 */
export const setRank = onCall(async (req) => {
  const callerUid = requireAdmin(req);
  const { uid, rankId } = (req.data ?? {}) as { uid?: string; rankId?: string };
  if (!uid || typeof uid !== "string") throw new HttpsError("invalid-argument", "Missing uid.");
  if (!rankId || typeof rankId !== "string") throw new HttpsError("invalid-argument", "Missing rankId.");

  const rank = await db.doc(`ranks/${rankId}`).get();
  if (!rank.exists) throw new HttpsError("not-found", "No such rank.");

  const tier = rank.get("tier") as Role | undefined;
  if (!tier || !ROLES.includes(tier)) {
    throw new HttpsError("failed-precondition", "That rank has no valid access tier.");
  }
  // Same guard as setRole: the last admin must not be able to lock the
  // project out of its own admin panel by picking the wrong rank.
  if (uid === callerUid && tier !== "admin") {
    throw new HttpsError("failed-precondition", "You cannot remove your own admin access.");
  }

  const name = String(rank.get("name") ?? rankId);
  const user = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, { ...user.customClaims, role: tier });
  await db.doc(`members/${uid}`).set({ role: tier, rankId, rankName: name }, { merge: true });
  await syncPublicProfile(uid);
  // A change has to bite now, not in an hour, particularly a demotion.
  await auth.revokeRefreshTokens(uid);

  return { uid, rankId, rankName: name, role: tier };
});

export const setRole = onCall(async (req) => {
  const callerUid = requireAdmin(req);
  const { uid, role } = (req.data ?? {}) as { uid?: string; role?: Role };

  if (!uid || typeof uid !== "string") throw new HttpsError("invalid-argument", "Missing uid.");
  if (!role || !ROLES.includes(role)) throw new HttpsError("invalid-argument", "Unknown role.");
  if (uid === callerUid && role !== "admin") {
    throw new HttpsError("failed-precondition", "You cannot remove your own admin role.");
  }

  const user = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, { ...user.customClaims, role });
  // Mirrored for display only; security rules read the claim, never this.
  await db.doc(`members/${uid}`).set({ role }, { merge: true });
  await syncPublicProfile(uid);
  // Revoked on purpose: a role change must take effect at once, particularly a
  // demotion, and claims otherwise linger in an issued token for up to an hour.
  // The cost is that the affected member is signed out and has to sign back in.
  await auth.revokeRefreshTokens(uid);

  return { uid, role };
});
