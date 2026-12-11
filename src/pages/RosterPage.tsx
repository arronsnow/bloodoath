import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { collection, onSnapshot } from "firebase/firestore";
import { firestore } from "../lib/firebase";
import { useContent } from "../lib/content";
import { avatarClass } from "../lib/avatars";
import type { Gender, Role } from "../types/guild";

interface RosterCharacter {
  id: string;
  firstName: string;
  lastName: string;
  race: string;
  gender: Gender;
  className: string;
  spec: string;
  professions: string[];
  level: number | null;
}

/** A published member, as the mirror stores them. */
interface Member {
  uid: string;
  username: string | null;
  displayName: string;
  photoURL: string | null;
  rank: string;
  rankName: string | null;
  character: RosterCharacter | null;
  characters: RosterCharacter[];
  mainId: string;
}

/**
 * One table row is one character, not one member: alts are listed too,
 * marked as such and attributed to the main they belong to. `mainName` is
 * carried on the row rather than looked up while rendering, so sorting and
 * filtering can both see it.
 */
interface RosterRow extends Omit<Member, "characters" | "character" | "mainId"> {
  character: RosterCharacter | null;
  isMain: boolean;
  mainName: string;
}

/**
 * Fallbacks only. A member who has been put on a rank carries its name, and
 * that is what shows; these cover anyone who never has been, and the four
 * tiers are the claims rather than anything the guild says out loud.
 */
const RANK_LABEL: Record<string, string> = {
  admin: "Guild Master",
  officer: "Officer",
  member: "Member",
  applicant: "Applicant",
};
const RANK_ORDER: Record<string, number> = { admin: 0, officer: 1, member: 2, applicant: 3 };

type SortKey = "name" | "rank" | "kind" | "mainof" | "race" | "class" | "spec" | "level";

const rankLabel = (r: { rankName: string | null; rank: string }) =>
  r.rankName || RANK_LABEL[r.rank] || r.rank;

const charName = (c: RosterCharacter | null) =>
  c ? [c.firstName, c.lastName].filter(Boolean).join(" ") : "";

const text = (row: RosterRow) =>
  [
    row.displayName,
    row.username ?? "",
    row.character?.firstName ?? "",
    row.character?.lastName ?? "",
    row.character?.race ?? "",
    row.character?.className ?? "",
    row.character?.spec ?? "",
    ...(row.character?.professions ?? []),
    rankLabel(row),
    row.isMain ? "main" : "alt",
    row.mainName,
  ]
    .join(" ")
    .toLowerCase();

/**
 * Everyone in the guild, and what they are rolling.
 *
 * Reads `publicProfiles`, which a Cloud Function mirrors from each member's
 * own document. That indirection is the whole reason this page can be public:
 * `members` is readable only by its owner and the officers, and Firestore
 * cannot hide individual fields, so the shareable slice lives in its own
 * collection. Nothing here is private -- no email, no availability, no
 * timezone, no identity links.
 *
 * Levels are blank until Blizzard exposes a Forever profile API. Nobody is
 * levelling anything before launch, and inventing a number would be worse than
 * an empty cell.
 */
export default function RosterPage() {
  const { classes, join } = useContent();
  const [rows, setRows] = useState<RosterRow[] | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("rank");
  const [desc, setDesc] = useState(false);

  useEffect(
    () =>
      onSnapshot(
        collection(firestore(), "publicProfiles"),
        (snap) =>
          setRows(
            /*
             * Flattened member-by-member into one row per character. A member
             * with no character at all still gets a row: they are in the
             * guild, and leaving them off would make the roster disagree with
             * the member count beside it.
             */
            snap.docs.flatMap((d): RosterRow[] => {
              const v = d.data();
              const base = {
                uid: d.id,
                username: (v.username as string) ?? null,
                displayName: (v.displayName as string) ?? "Unnamed",
                photoURL: (v.photoURL as string) ?? null,
                rank: (v.role as string) ?? "member",
                rankName: (v.rankName as string) ?? null,
              };
              const list = (v.characters as RosterCharacter[]) ?? [];
              const legacy = (v.character as RosterCharacter) ?? null;
              const chars = list.length ? list : legacy ? [legacy] : [];
              if (!chars.length) return [{ ...base, character: null, isMain: true, mainName: "" }];

              const mainId = (v.mainId as string) ?? chars[0]?.id;
              const mainName = charName(chars.find((c) => c.id === mainId) ?? chars[0]);
              return chars.map((c) => ({
                ...base,
                character: c,
                isMain: c.id === mainId,
                mainName,
              }));
            }),
          ),
        (e) => console.warn("roster", e.message),
      ),
    [],
  );

  const art = useMemo(() => {
    return {
      race: (name: string, gender: Gender) => join.races.find((r) => r.name === name)?.icons[gender],
      cls: (name: string) => classes.find((c) => c.name === name)?.icon,
      spec: (cls: string, spec: string) =>
        classes.find((c) => c.name === cls)?.specs.find((s) => s.name === spec)?.icon,
      role: (cls: string, spec: string) =>
        classes.find((c) => c.name === cls)?.specs.find((s) => s.name === spec)?.role,
      profession: (name: string) => join.professions.find((p) => p.name === name)?.icon,
    };
  }, [classes, join]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = (rows ?? []).filter((r) => !q || text(r).includes(q));
    const by = (r: RosterRow) => {
      switch (sort) {
        case "rank":
          return RANK_ORDER[r.rank] ?? 9;
        case "kind":
          // Mains first, which is the order anyone scanning the roster wants.
          return r.isMain ? 0 : 1;
        case "mainof":
          return r.mainName.toLowerCase();
        case "race":
          return r.character?.race ?? "";
        case "class":
          return r.character?.className ?? "";
        case "spec":
          return r.character?.spec ?? "";
        case "level":
          return r.character?.level ?? -1;
        default:
          return (r.character?.firstName || r.displayName).toLowerCase();
      }
    };
    return filtered.sort((a, b) => {
      const x = by(a);
      const y = by(b);
      const cmp = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      /*
       * Stable second and third keys. One member now owns several rows, so
       * name alone no longer separates them -- without the character name
       * their alts would shuffle between renders.
       */
      return (
        (desc ? -cmp : cmp) ||
        a.displayName.localeCompare(b.displayName) ||
        Number(b.isMain) - Number(a.isMain) ||
        charName(a.character).localeCompare(charName(b.character))
      );
    });
  }, [rows, query, sort, desc]);

  const stats = useMemo(() => {
    const all = rows ?? [];
    const rolled = all.filter((r) => r.character?.className);
    const roles = new Map<Role, number>();
    const byClass = new Map<string, number>();
    for (const r of rolled) {
      const c = r.character!;
      byClass.set(c.className, (byClass.get(c.className) ?? 0) + 1);
      const role = art.role(c.className, c.spec);
      if (role) roles.set(role, (roles.get(role) ?? 0) + 1);
    }
    return {
      // One row is one character now, so the member count has to come from
      // the uids rather than the row count, or somebody with four alts would
      // read as four members.
      members: new Set(all.map((r) => r.uid)).size,
      rolled: rolled.length,
      roles: (["Tank", "Healer", "Melee", "Ranged"] as Role[]).map((r) => [r, roles.get(r) ?? 0] as const),
      classes: [...byClass.entries()].sort((a, b) => b[1] - a[1]),
    };
  }, [rows, art]);

  const head = (key: SortKey, label: string) => (
    <th scope="col">
      <button
        type="button"
        className={sort === key ? "sort on" : "sort"}
        onClick={() => {
          if (sort === key) return setDesc((d) => !d);
          setSort(key);
          setDesc(false);
        }}
      >
        {label}
        {sort === key && <span aria-hidden="true">{desc ? " ↓" : " ↑"}</span>}
      </button>
    </th>
  );

  return (
    <main id="top" className="account roster-page">
      <div className="wrap">
        <div className="sec-head">
          <h2>Guild roster</h2>
        </div>

        {rows === null ? (
          <p className="account-note">Loading the roster…</p>
        ) : rows.length === 0 ? (
          <p className="account-note">
            Nobody has signed the charter yet. <Link to="/#join">Create an account</Link> and you will be the
            first name on it.
          </p>
        ) : (
          <>
            <div className="roster-stats">
              <div className="stat">
                <span className="stat-n">{stats.members}</span>
                <span className="stat-k">{stats.members === 1 ? "member" : "members"}</span>
              </div>
              <div className="stat">
                <span className="stat-n">{stats.rolled}</span>
                <span className="stat-k">{stats.rolled === 1 ? "character" : "characters"}</span>
              </div>
              {stats.roles.map(([role, n]) => (
                <div className="stat" key={role}>
                  <span className="stat-n">{n}</span>
                  <span className="stat-k">{role}</span>
                </div>
              ))}
            </div>

            {stats.classes.length > 0 && (
              <div className="roster-classes">
                {stats.classes.map(([name, n]) => (
                  <span className="class-tally" key={name} title={`${n} ${name}`}>
                    <img src={art.cls(name)} alt="" loading="lazy" />
                    {name} <strong>{n}</strong>
                  </span>
                ))}
              </div>
            )}

            <div className="roster-tools">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, class, race, spec, profession…"
                aria-label="Search the roster"
              />
              <span className="account-fine">
                {shown.length} of {rows.length} {rows.length === 1 ? "character" : "characters"}
              </span>
            </div>

            <div className="roster-scroll">
              <table className="roster-table wide">
                <thead>
                  <tr>
                    {head("name", "Character")}
                    {head("rank", "Rank")}
                    {head("kind", "Main / alt")}
                    {head("mainof", "Alt of")}
                    {head("race", "Race")}
                    {head("class", "Class")}
                    {head("spec", "Spec")}
                    <th scope="col">Professions</th>
                    {head("level", "Level")}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const c = r.character;
                    return (
                      <tr key={`${r.uid}:${r.character?.id ?? "none"}`}>
                        <td>
                          <span className="who">
                            <span className="avatar avatar-static avatar-xs">
                              {r.photoURL ? (
                                <img src={r.photoURL} alt="" className={avatarClass(r.photoURL)} />
                              ) : (
                                <span className="avatar-initial">
                                  {(c?.firstName || r.displayName).charAt(0).toUpperCase()}
                                </span>
                              )}
                            </span>
                            <span className="who-text">
                              <strong>{charName(c) || r.displayName}</strong>
                              {/*
                                * Only when it says something the line above
                                * did not. A member with no username whose
                                * display name matches their character was
                                * having it printed twice, which read as the
                                * roster listing them twice over.
                                */}
                              {r.username ? (
                                <Link className="account-fine" to={`/u/${r.username}`}>
                                  @{r.username}
                                </Link>
                              ) : (
                                charName(c) &&
                                r.displayName !== charName(c) && (
                                  <span className="account-fine">{r.displayName}</span>
                                )
                              )}
                            </span>
                          </span>
                        </td>
                        <td>
                          <span className={r.rank === "member" || r.rank === "applicant" ? "badge" : "badge open"}>
                            {rankLabel(r)}
                          </span>
                        </td>
                        <td>
                          {c ? (
                            <span className={r.isMain ? "badge open" : "badge"}>{r.isMain ? "Main" : "Alt"}</span>
                          ) : (
                            <Blank />
                          )}
                        </td>
                        {/* Empty on a main, not "Not set": a main is not an
                            alt of anything, which is different from a missing
                            value, and the badge beside it already says so. */}
                        <td>{!r.isMain && r.mainName ? r.mainName : null}</td>
                        <td>{c?.race ? <Cell icon={art.race(c.race, c.gender)} label={c.race} /> : <Blank />}</td>
                        <td>
                          {c?.className ? <Cell icon={art.cls(c.className)} label={c.className} /> : <Blank />}
                        </td>
                        <td>
                          {c?.spec ? <Cell icon={art.spec(c.className, c.spec)} label={c.spec} /> : <Blank />}
                        </td>
                        <td>
                          {c?.professions.length ? (
                            <span className="prof-row">
                              {c.professions.map((p) => (
                                <img key={p} src={art.profession(p)} alt={p} title={p} loading="lazy" />
                              ))}
                            </span>
                          ) : (
                            <Blank />
                          )}
                        </td>
                        <td>{c?.level ?? <Blank />}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <p className="account-fine">
              Every declared character, mains and alts. Role and class counts cover all of them, so they read as
              coverage rather than as a raid roster. Levels arrive with the Battle.net import once Forever exposes
              a profile API; until then this is what each member says they are rolling.
            </p>
          </>
        )}
      </div>
    </main>
  );
}

const Cell = ({ icon, label }: { icon?: string; label: string }) => (
  <span className="cell-art">
    {icon && <img src={icon} alt="" loading="lazy" />}
    {label}
  </span>
);

const Blank = () => <span className="account-fine">Not set</span>;
