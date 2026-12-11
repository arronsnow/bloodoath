import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, collection, getDocs } from "firebase/firestore";

let env: RulesTestEnvironment;

const anon = () => env.unauthenticatedContext().firestore();
const as = (uid: string, role?: string) =>
  env.authenticatedContext(uid, role ? { role } : {}).firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "bloodoath-rules-test",
    firestore: {
      rules: readFileSync("firestore.rules", "utf8"),
      host: "127.0.0.1",
      port: 8080,
    },
  });
});

afterAll(async () => await env.cleanup());
beforeEach(async () => await env.clearFirestore());

describe("site content", () => {
  it("is world readable", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "site/settings"), { realm: "TBD" });
    });
    await assertSucceeds(getDoc(doc(anon(), "site/settings")));
  });

  it("is not writable by anonymous visitors or plain members", async () => {
    await assertFails(setDoc(doc(anon(), "site/settings"), { realm: "Hacked" }));
    await assertFails(setDoc(doc(as("u1", "member"), "site/settings"), { realm: "Hacked" }));
  });

  it("is writable by officers and admins", async () => {
    await assertSucceeds(setDoc(doc(as("o1", "officer"), "site/settings"), { realm: "Whitemane" }));
    await assertSucceeds(setDoc(doc(as("a1", "admin"), "site/content/faq/one"), { q: "?" }));
  });
});

describe("the first-admin latch", () => {
  it("cannot be written by anyone, including an officer or an admin", async () => {
    await assertFails(setDoc(doc(anon(), "site/bootstrap"), { adminClaimed: false }));
    await assertFails(setDoc(doc(as("m1", "member"), "site/bootstrap"), { adminClaimed: false }));
    // The important one: an officer must not be able to re-open the bootstrap.
    await assertFails(setDoc(doc(as("o1", "officer"), "site/bootstrap"), { adminClaimed: false }));
    await assertFails(setDoc(doc(as("a1", "admin"), "site/bootstrap"), { adminClaimed: false }));
  });

  it("is not readable below admin", async () => {
    await assertFails(getDoc(doc(as("o1", "officer"), "site/bootstrap")));
    await assertSucceeds(getDoc(doc(as("a1", "admin"), "site/bootstrap")));
  });
});

describe("public profiles", () => {
  it("are world readable and written only by the mirror", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "publicProfiles/u1"), { username: "grimfang" });
    });
    await assertSucceeds(getDoc(doc(anon(), "publicProfiles/u1")));
    await assertFails(setDoc(doc(as("u1", "member"), "publicProfiles/u1"), { username: "grimfang" }));
    await assertFails(setDoc(doc(as("a1", "admin"), "publicProfiles/u2"), { username: "impostor" }));
  });
});

describe("usernames", () => {
  it("are readable so availability can be checked, and writable by nobody", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "usernames/grimfang"), { uid: "u1" });
    });
    await assertSucceeds(getDoc(doc(anon(), "usernames/grimfang")));
    // Squatting a free name, or repointing somebody else's, both have to fail.
    await assertFails(setDoc(doc(as("u2", "member"), "usernames/taken-by-nobody"), { uid: "u2" }));
    await assertFails(setDoc(doc(as("u2", "member"), "usernames/grimfang"), { uid: "u2" }));
  });

  it("cannot be forged on the member doc", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "members/u1"), { displayName: "Grimfang", role: "member" });
    });
    await assertFails(updateDoc(doc(as("u1", "member"), "members/u1"), { username: "admin" }));
    await assertFails(updateDoc(doc(as("u1", "member"), "members/u1"), { usernameKey: "admin" }));
  });
});

describe("ranks", () => {
  /*
   * Admin-only to write, unlike the rest of the site content, which officers
   * edit. A rank carries the tier it grants, so an officer who could add one
   * with tier 'admin' could be handed it and own the project.
   */
  it("is readable by anyone, because the public roster prints the label", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "ranks/raider"), { name: "Raider", tier: "member" });
    });
    await assertSucceeds(getDoc(doc(anon(), "ranks/raider")));
  });

  it("cannot be written by a member or an officer", async () => {
    await assertFails(setDoc(doc(as("u1", "member"), "ranks/invented"), { name: "Boss", tier: "admin" }));
    await assertFails(setDoc(doc(as("o1", "officer"), "ranks/invented"), { name: "Boss", tier: "admin" }));
  });

  it("can be written by an admin", async () => {
    await assertSucceeds(setDoc(doc(as("a1", "admin"), "ranks/trial"), { name: "Trial", tier: "member" }));
  });
});

describe("join announcement", () => {
  /*
   * announceJoin stamps this once the request-to-join channel has been told.
   * A member who could write it themselves could set it on the way in and
   * never be announced at all, which is the one thing the notification is for.
   */
  it("cannot be pre-stamped by the member it is about", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "members/u1"), { displayName: "Grimfang", role: "member" });
    });
    await assertFails(updateDoc(doc(as("u1", "member"), "members/u1"), { announcedAt: new Date() }));
    // The rank is set by setRank, which is admin-only; writing it here would
    // let a member relabel themselves Guild Master on the public roster.
    await assertFails(updateDoc(doc(as("u1", "member"), "members/u1"), { rankName: "Guild Master" }));
    await assertFails(updateDoc(doc(as("u1", "member"), "members/u1"), { rankId: "guild-master" }));
    // The rest of the profile still edits normally.
    await assertSucceeds(updateDoc(doc(as("u1", "member"), "members/u1"), { timezone: "America/New_York" }));
  });
});

describe("blue posts", () => {
  it("are public to read and written only by the sync", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "blueposts/1"), { title: "Increased Weather Effects" });
    });
    await assertSucceeds(getDoc(doc(anon(), "blueposts/1")));
    await assertFails(setDoc(doc(as("o1", "officer"), "blueposts/1"), { title: "Edited" }));
    await assertFails(setDoc(doc(as("a1", "admin"), "blueposts/2"), { title: "Made up" }));
  });
});

describe("the roster count", () => {
  it("is world readable, and no officer can inflate it", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "site/stats"), { members: 3 });
    });
    await assertSucceeds(getDoc(doc(anon(), "site/stats")));
    await assertFails(setDoc(doc(as("o1", "officer"), "site/stats"), { members: 500 }));
    await assertFails(setDoc(doc(as("a1", "admin"), "site/stats"), { members: 500 }));
  });
});

describe("the Forever API watch", () => {
  it("is world readable but writable by nobody", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "site/apiWatch"), { foreverAvailable: false });
    });
    await assertSucceeds(getDoc(doc(anon(), "site/apiWatch")));
    await assertFails(setDoc(doc(as("o1", "officer"), "site/apiWatch"), { foreverAvailable: true }));
    await assertFails(setDoc(doc(as("a1", "admin"), "site/apiWatch"), { foreverAvailable: true }));
  });
});

describe("members", () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "members/u1"), {
        displayName: "Grimfang",
        role: "member",
        timezone: "ET",
      });
    });
  });

  it("is private to the member and officers", async () => {
    await assertSucceeds(getDoc(doc(as("u1", "member"), "members/u1")));
    await assertSucceeds(getDoc(doc(as("o1", "officer"), "members/u1")));
    await assertFails(getDoc(doc(as("u2", "member"), "members/u1")));
    await assertFails(getDoc(doc(anon(), "members/u1")));
  });

  it("lets a member edit their own harmless fields", async () => {
    await assertSucceeds(updateDoc(doc(as("u1", "member"), "members/u1"), { timezone: "PT" }));
  });

  it("lets a member set their own availability", async () => {
    await assertSucceeds(
      updateDoc(doc(as("u1", "member"), "members/u1"), {
        timezone: "America/New_York",
        utcOffset: -240,
        availability: {
          days: {
            tue: [{ from: "13:00", to: "16:00" }, { from: "21:00", to: "00:00" }],
            thu: [{ from: "20:00", to: "23:00" }],
          },
          note: "Flexible with notice",
        },
      }),
    );
  });

  it("stops a member rewriting their own email field", async () => {
    await assertFails(updateDoc(doc(as("u1", "member"), "members/u1"), { email: "admin@arronsnow.com" }));
  });

  /*
   * Both of these are mirrored into publicProfiles by the updateProfile
   * callable, which runs on the Admin SDK and so is not bound by these rules.
   * A direct write would change the private doc and leave the public one
   * stale, because nothing triggers on this collection.
   */
  it("stops a member writing the fields that are mirrored publicly", async () => {
    await assertFails(
      updateDoc(doc(as("u1", "member"), "members/u1"), { photoURL: "/assets/icons/warrior.webp" }),
    );
    await assertFails(updateDoc(doc(as("u1", "member"), "members/u1"), { displayName: "Someone Else" }));
  });

  it("stops a member granting themselves a role", async () => {
    await assertFails(updateDoc(doc(as("u1", "member"), "members/u1"), { role: "admin" }));
  });

  it("stops a member forging an identity link", async () => {
    await assertFails(
      updateDoc(doc(as("u1", "member"), "members/u1"), { battlenet: { id: "9", battletag: "Fake#1" } }),
    );
    await assertFails(updateDoc(doc(as("u1", "member"), "members/u1"), { discord: { id: "9" } }));
    await assertFails(updateDoc(doc(as("u1", "member"), "members/u1"), { providers: ["admin"] }));
  });

  it("stops a member editing somebody else", async () => {
    await assertFails(updateDoc(doc(as("u2", "member"), "members/u1"), { timezone: "PT" }));
  });
});

describe("characters", () => {
  it("are readable by the owner and officers, not by other members", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "members/u1/characters/1"), { name: "Grimfang" });
    });
    await assertSucceeds(getDocs(collection(as("u1", "member"), "members/u1/characters")));
    await assertSucceeds(getDocs(collection(as("o1", "officer"), "members/u1/characters")));
    await assertFails(getDocs(collection(as("u2", "member"), "members/u1/characters")));
  });
});

describe("applications", () => {
  it("can be submitted by the public wizard but only read by officers", async () => {
    await assertSucceeds(setDoc(doc(anon(), "applications/a1"), { name: "Grimfang", status: "new" }));
    await assertFails(getDoc(doc(anon(), "applications/a1")));
    await assertFails(getDoc(doc(as("u1", "member"), "applications/a1")));
    await assertSucceeds(getDoc(doc(as("o1", "officer"), "applications/a1")));
  });
});

describe("events", () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), "events/e1"), { title: "MC", status: "tbd" });
    });
  });

  it("are readable by signed-in members only", async () => {
    await assertSucceeds(getDoc(doc(as("u1", "member"), "events/e1")));
    await assertFails(getDoc(doc(anon(), "events/e1")));
  });

  it("are only editable by officers", async () => {
    await assertFails(updateDoc(doc(as("u1", "member"), "events/e1"), { title: "Cancelled" }));
    await assertSucceeds(updateDoc(doc(as("o1", "officer"), "events/e1"), { title: "MC night" }));
  });

  it("let a member sign themselves up but not others", async () => {
    await assertSucceeds(setDoc(doc(as("u1", "member"), "events/e1/signups/u1"), { status: "confirmed" }));
    await assertFails(setDoc(doc(as("u1", "member"), "events/e1/signups/u2"), { status: "declined" }));
  });
});
