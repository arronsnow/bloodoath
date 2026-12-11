import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { guild as defaults, type Guild } from "../types/guild";

/**
 * Site content, with `guild.json` as the build-time default and Firestore
 * layered on top.
 *
 * Two things this has to protect. The public page must not wait on a network
 * round trip — it renders the bundled defaults on the first frame, exactly as
 * the prototype does, and swaps in Firestore once it arrives. And the Firebase
 * SDK must stay out of the landing bundle, so it is imported dynamically from
 * inside the effect rather than at module scope; a visitor downloads it only
 * after the page has already painted.
 *
 * If Firestore is unreachable, blocked, or simply not seeded yet, the site
 * keeps running on the defaults.
 */

type Row = Record<string, unknown> & { id: string; order?: number };
type Collections = Partial<Record<"roadmap" | "classes" | "programs" | "faq" | "news", Row[]>>;
type Stats = { members?: number };

const ContentContext = createContext<Guild>(defaults);

const byOrder = (a: Row, b: Row) => (a.order ?? 0) - (b.order ?? 0);
const sorted = (rows: Row[]) => rows.slice().sort(byOrder);

function merge(settings: Record<string, unknown> | null, stats: Stats, cols: Collections): Guild {
  const g: Guild = { ...defaults, site: { ...defaults.site, ...(settings ?? {}) } };

  // The roster counts itself. `site/stats` is maintained by a Firestore
  // trigger, so the strip shows what is actually there rather than a number an
  // officer has to remember to update; the seeded default covers the moment
  // before it arrives.
  if (typeof stats.members === "number") g.site.membersSigned = stats.members;

  if (cols.roadmap?.length) {
    g.roadmap = sorted(cols.roadmap).map((d) => ({
      when: String(d.when ?? ""),
      title: String(d.title ?? ""),
      text: String(d.text ?? ""),
      state: (d.state ?? "") as Guild["roadmap"][number]["state"],
    }));
  }

  if (cols.classes?.length) {
    g.classes = sorted(cols.classes).map((d) => {
      const specs = (Array.isArray(d.specs) ? d.specs : []) as Guild["classes"][number]["specs"];
      return {
        name: String(d.name ?? ""),
        color: String(d.color ?? "#888"),
        // Derived, never stored: a class's roles are exactly the roles its
        // specs cover, so the filter can never disagree with the chips.
        roles: [...new Set(specs.map((s) => s.role))] as Guild["classes"][number]["roles"],
        status: (d.status ?? "open") as Guild["classes"][number]["status"],
        icon: String(d.icon ?? ""),
        specs,
      };
    });
  }

  if (cols.programs?.length) {
    g.programs = {
      ...defaults.programs,
      cards: sorted(cols.programs).map((d) => ({
        id: String(d.id ?? ""),
        className: String(d.className ?? ""),
        title: String(d.title ?? ""),
        text: String(d.text ?? ""),
        ...(d.visual ? { visual: String(d.visual) } : {}),
        ...(d.image ? { image: String(d.image) } : {}),
        ...(Array.isArray(d.tags) && d.tags.length ? { tags: d.tags as string[] } : {}),
        ...(d.bigStat ? { bigStat: String(d.bigStat) } : {}),
        ...(d.miniStat ? { miniStat: String(d.miniStat) } : {}),
      })),
    };
  }

  if (cols.faq?.length) {
    g.faq = sorted(cols.faq).map((d) => [String(d.q ?? ""), String(d.a ?? "")] as [string, string]);
  }

  if (cols.news?.length) {
    g.news = sorted(cols.news.filter((d) => !d.draft)).map((d) => ({
      date: String(d.date ?? ""),
      tag: String(d.tag ?? ""),
      title: String(d.title ?? ""),
      hue: Number(d.hue ?? 355),
      image: typeof d.image === "string" && d.image ? d.image : undefined,
    }));
  }

  return g;
}

export function ContentProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Record<string, unknown> | null>(null);
  const [stats, setStats] = useState<Stats>({});
  const [cols, setCols] = useState<Collections>({});

  useEffect(() => {
    let cancelled = false;
    const unsubs: (() => void)[] = [];

    (async () => {
      const { firebaseEnabled, firestore } = await import("./firebase");
      if (!firebaseEnabled || cancelled) return;

      const { collection, doc, onSnapshot } = await import("firebase/firestore");
      if (cancelled) return;

      const db = firestore();
      const warn = (what: string) => (e: Error) => console.warn(`content: ${what}`, e.message);

      unsubs.push(
        onSnapshot(doc(db, "site/settings"), (s) => setSettings(s.data() ?? null), warn("settings")),
        onSnapshot(doc(db, "site/stats"), (s) => setStats((s.data() ?? {}) as Stats), warn("stats")),
      );

      for (const name of ["roadmap", "classes", "programs", "faq"] as const) {
        unsubs.push(
          onSnapshot(
            collection(db, "site", "content", name),
            (s) => setCols((c) => ({ ...c, [name]: s.docs.map((d) => ({ id: d.id, ...d.data() })) as Row[] })),
            warn(name),
          ),
        );
      }

      /*
       * Constrained to published posts, and not as an optimisation: the news
       * rule is `draft == false || isOfficer()`, and Firestore rules are not
       * filters. An unconstrained listen asks for documents the rule might deny,
       * so it is refused outright — which silently cost every signed-out visitor
       * the entire news feed, falling back to the bundled defaults.
       */
      const { query, where } = await import("firebase/firestore");
      unsubs.push(
        onSnapshot(
          query(collection(db, "news"), where("draft", "==", false)),
          (s) => setCols((c) => ({ ...c, news: s.docs.map((d) => ({ id: d.id, ...d.data() })) as Row[] })),
          warn("news"),
        ),
      );

      // Unmounted while the dynamic imports were in flight.
      if (cancelled) unsubs.forEach((u) => u());
    })();

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, []);

  const value = useMemo(() => merge(settings, stats, cols), [settings, stats, cols]);

  return <ContentContext.Provider value={value}>{children}</ContentContext.Provider>;
}

export const useContent = () => useContext(ContentContext);
