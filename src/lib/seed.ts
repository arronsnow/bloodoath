import { collection, doc, getDocs, writeBatch } from "firebase/firestore";
import { firestore } from "./firebase";
import { guild } from "../types/guild";

/**
 * Write the bundled defaults into Firestore.
 *
 * Runs in the browser under the signed-in officer's credentials, so a fresh
 * project needs no service-account key — the security rules already allow
 * officers to write site content, and this asks for nothing they couldn't do
 * through the editor by hand.
 *
 * Slugs are derived from the content rather than auto-generated, so re-seeding
 * overwrites the same documents instead of duplicating them.
 */

const slug = (s: string, i: number) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || `item-${i}`;

export interface SeedResult {
  written: number;
  collections: Record<string, number>;
}

export async function seedFromDefaults(): Promise<SeedResult> {
  const db = firestore();
  const batch = writeBatch(db);
  const counts: Record<string, number> = {};
  let written = 0;

    /*
   * Content documents are replaced, not merged.
   *
   * The button says re-seeding overwrites what is in those fields, and a merge
   * cannot honour that: a field the defaults no longer carry would survive
   * forever. Dropping "bigStat" from a card is a content change like any other,
   * and it has to actually reach Firestore.
   */
  const put = (name: string, ref: ReturnType<typeof doc>, data: Record<string, unknown>) => {
    batch.set(ref, data);
    counts[name] = (counts[name] ?? 0) + 1;
    written++;
  };

  /*
   * Settings is the exception and stays merged. It holds fields the defaults
   * know nothing about -- the admin-claimed latch mirror, and the WoW namespace
   * an admin fills in by hand after probing -- and replacing the document would
   * quietly throw them away.
   */
  batch.set(doc(db, "site/settings"), { ...guild.site }, { merge: true });
  counts.settings = 1;
  written++;

  guild.roadmap.forEach((s, i) =>
    put("roadmap", doc(db, "site", "content", "roadmap", slug(s.title, i)), { ...s, order: i }),
  );

  guild.classes.forEach((c, i) =>
    put("classes", doc(db, "site", "content", "classes", slug(c.name, i)), { ...c, order: i }),
  );

  guild.programs.cards.forEach((c, i) =>
    put("programs", doc(db, "site", "content", "programs", c.id || slug(c.title, i)), { ...c, order: i }),
  );

  guild.faq.forEach(([q, a], i) =>
    put("faq", doc(db, "site", "content", "faq", slug(q, i)), { q, a, order: i }),
  );

  guild.news.forEach((n, i) =>
    put("news", doc(db, "news", slug(n.title, i)), { ...n, body: "", draft: false, order: i }),
  );

  /*
   * A starting set of ranks, written only when there are none.
   *
   * Everything else here is content the seed owns and may overwrite. Ranks
   * are not: once the guild has renamed them, deleted some and added their
   * own, rewriting the defaults resurrects every rank they removed and sits a
   * seeded copy beside each one they replaced. Which is exactly what it did.
   */
  if ((await getDocs(collection(db, "ranks"))).empty) {
    DEFAULT_RANKS.forEach((r, i) => put("ranks", doc(db, "ranks", slug(r.name, i)), { ...r, order: i }));
  }

  await batch.commit();
  return { written, collections: counts };
}

/*
 * Rank names are the guild's own; the tier is what each one actually grants.
 *
 * Two ranks carry `admin` on purpose. Guild Master is a title and there is
 * only ever one of those, but running the site is a separate job -- somebody
 * has to be able to edit roles and remove accounts without being handed the
 * guild. Without a second admin-tier rank the only way to give someone the
 * access is to call them Guild Master, which is not the same thing at all.
 */
export const DEFAULT_RANKS = [
  { name: "Admin", tier: "admin" },
  { name: "Guild Master", tier: "admin" },
  { name: "Officer", tier: "officer" },
  { name: "Raider", tier: "member" },
  { name: "Member", tier: "member" },
  { name: "Trial", tier: "member" },
  { name: "Applicant", tier: "applicant" },
];

/** How much is already in Firestore, so the admin page can say whether seeding is needed. */
export async function contentCounts(): Promise<Record<string, number>> {
  const db = firestore();
  const out: Record<string, number> = {};
  for (const name of ["roadmap", "classes", "programs", "faq"]) {
    out[name] = (await getDocs(collection(db, "site", "content", name))).size;
  }
  out.news = (await getDocs(collection(db, "news"))).size;
  out.ranks = (await getDocs(collection(db, "ranks"))).size;
  return out;
}
