import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, type DocumentData } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { firestore, functions } from "../../lib/firebase";
import { useAuth } from "../../lib/auth";
import {
  DAYS,
  OFFSETS,
  bestWindows,
  coverage,
  formatOffset,
  guessOffset,
  hourLabel,
  offsetLabel,
  summarise,
  toDays,
  type Availability,
  type RosterMember,
} from "../../lib/availability";

/**
 * What the screen shows, on top of what the overlap maths needs. RosterMember
 * is deliberately the smaller shape: coverage() should not be able to depend on
 * a role or on whether somebody filled a field in.
 */
interface Row extends RosterMember {
  role: string;
  rankId: string;
  rankName: string;
  hasOffset: boolean;
}

interface Rank {
  id: string;
  name: string;
  tier: string;
  order: number;
}

/**
 * Who is around, and when — the reason availability is collected at all.
 *
 * Everything here is read in one timezone, chosen at the top and defaulting to
 * the officer's own. That conversion is the entire job: "Tuesday 8pm" in Sydney
 * and "Tuesday 8pm" in New York are seventeen hours apart, and a grid that
 * stacked them in one column would show an overlap that does not exist. Members
 * are stored in their own local time precisely so this screen can move them.
 *
 * Officers only, by the Firestore rules on `members` — this is the roster, not
 * a public page, and availability is never mirrored to a public profile.
 */
export default function AdminRoster() {
  const [members, setMembers] = useState<DocumentData[] | null>(null);
  const [offset, setOffset] = useState(guessOffset());
  const [ranks, setRanks] = useState<Rank[]>([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const { isAdmin } = useAuth();

  useEffect(
    () =>
      onSnapshot(
        collection(firestore(), "members"),
        (snap) => setMembers(snap.docs.map((d) => ({ uid: d.id, ...d.data() }))),
        (e) => console.warn("roster", e.message),
      ),
    [],
  );

  useEffect(
    () =>
      onSnapshot(
        collection(firestore(), "ranks"),
        (snap) =>
          setRanks(
            snap.docs
              .map((d) => ({
                id: d.id,
                name: String(d.data().name ?? d.id),
                tier: String(d.data().tier ?? ""),
                order: typeof d.data().order === "number" ? (d.data().order as number) : 99,
              }))
              // By the order set in Roles, not alphabetically: the list is a
              // hierarchy, and sorting it A-Z put Applicant above Guild Master.
              .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
          ),
        () => setRanks([]),
      ),
    [],
  );

  /*
   * Only an admin may move somebody. Officers read this page for availability
   * and the rules let them; the callable refuses them regardless, so the
   * select is simply not rendered rather than offered and then denied.
   */
  async function assign(uid: string, rankId: string) {
    setBusy(uid);
    setMsg("");
    try {
      await httpsCallable(functions(), "setRank")({ uid, rankId });
      setMsg("Rank updated. They will be signed out so it takes effect at once.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not change that.");
    } finally {
      setBusy("");
    }
  }

  const roster = useMemo<Row[]>(
    () =>
      (members ?? [])
        .map((m) => ({
          uid: m.uid as string,
          name: (m.displayName as string) || (m.username as string) || "Unnamed",
          role: (m.role as string) ?? "member",
          rankId: (m.rankId as string) ?? "",
          rankName: (m.rankName as string) ?? "",
          offset: typeof m.utcOffset === "number" ? m.utcOffset : 0,
          hasOffset: typeof m.utcOffset === "number",
          days: toDays(m.availability as Availability | undefined),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [members],
  );

  // Somebody who has not filled the form in is not "free all week", and must
  // not be counted as available. They are listed, and listed as unanswered.
  const answered = roster.filter((m) => DAYS.some((d) => m.days[d.key].length));
  const grid = useMemo(() => coverage(answered, offset), [answered, offset]);
  const best = useMemo(() => bestWindows(grid), [grid]);
  const peak = Math.max(1, ...grid.flat());

  if (!members) return <p className="account-note">Loading the roster…</p>;

  return (
    <div className="roster">
      <header className="admin-head">
        <div>
          <h2>Roster</h2>
          <p className="account-note">
            {answered.length} of {roster.length}{" "}
            {roster.length === 1 ? "member has" : "members have"} said when they are around.
          </p>
        </div>
        <label className="field">
          Show times in
          <select value={offset} onChange={(e) => setOffset(Number(e.target.value))}>
            {OFFSETS.map((o) => (
              <option key={o.minutes} value={o.minutes}>
                {offsetLabel(o)}
              </option>
            ))}
          </select>
        </label>
      </header>

      {answered.length === 0 ? (
        <p className="account-note">
          Nobody has filled in their availability yet. It lives on the profile page, under Availability.
        </p>
      ) : (
        <>
          <section className="account-card">
            <h3>Best windows</h3>
            <p className="account-note">
              The longest stretches where the most people are free at once. A raid needs everybody there together,
              so a short window with more people beats a long one with fewer.
            </p>
            <ul className="best-list">
              {best.length ? (
                best.map((w) => (
                  <li key={`${w.day}-${w.from}`}>
                    <strong>
                      {DAYS[w.day].label} {hourLabel(w.from)}–{hourLabel(w.to % 24)}
                    </strong>
                    <span className="account-fine">
                      {w.count} of {answered.length} free
                    </span>
                  </li>
                ))
              ) : (
                <li>
                  <span className="account-fine">No stretch of two hours or more has anybody free yet.</span>
                </li>
              )}
            </ul>
          </section>

          <section className="account-card">
            <h3>The week</h3>
            <p className="account-note">
              Every hour of the week, shaded by how many people are free. All times {formatOffset(offset)}.
            </p>
            {/* A scroller rather than a squeeze: twenty-four legible hour
                columns will not fit an admin pane, and a heat grid nobody can
                read the hours on answers nothing. */}
            <div className="heat-scroll">
              <table className="heat">
                <thead>
                  <tr>
                    <th />
                    {Array.from({ length: 24 }, (_, h) => (
                      <th key={h} scope="col">
                        {h % 3 === 0 ? hourLabel(h) : ""}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {DAYS.map((d, day) => (
                    <tr key={d.key}>
                      <th scope="row">{d.label}</th>
                      {grid[day].map((count, hour) => (
                        <td
                          key={hour}
                          className={count ? "on" : ""}
                          style={count ? { opacity: 0.25 + 0.75 * (count / peak) } : undefined}
                          title={`${d.label} ${hourLabel(hour)} · ${count} free`}
                        >
                          {count || ""}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <section className="account-card">
        <h3>Everybody</h3>
        {isAdmin && !ranks.length && (
          <p className="account-note">
            No ranks defined yet. Add them under <strong>Roles</strong> and they will appear here.
          </p>
        )}
        {msg && <p className="account-fine">{msg}</p>}
        <table className="roster-table">
          <thead>
            <tr>
              <th>Member</th>
              <th>Rank</th>
              <th>Timezone</th>
              <th>When they are around</th>
            </tr>
          </thead>
          <tbody>
            {roster.map((m) => {
              const lines = summarise(m.days);
              return (
                <tr key={m.uid}>
                  <td>
                    <strong>{m.name}</strong>
                    {m.role !== "member" && <span className="badge open">{m.rankName || m.role}</span>}
                  </td>
                  <td>
                    {isAdmin && ranks.length ? (
                      <select
                        value={m.rankId}
                        disabled={busy === m.uid}
                        aria-label={`Rank for ${m.name}`}
                        onChange={(e) => void assign(m.uid, e.target.value)}
                      >
                        <option value="" disabled>
                          {m.rankName || m.role}
                        </option>
                        {ranks.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} ({r.tier})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="account-fine">{m.rankName || m.role}</span>
                    )}
                  </td>
                  <td className="account-fine">{m.hasOffset ? formatOffset(m.offset) : "Not set"}</td>
                  <td>
                    {lines.length ? (
                      <ul className="roster-when">
                        {lines.map((l) => (
                          <li key={l.when}>
                            <span className="account-fine">{l.when}</span> {l.times}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="account-fine">Not answered</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="account-fine">
          Each member's own words, in their own timezone. The grid above is the same data moved into{" "}
          {formatOffset(offset)}.
        </p>
      </section>
    </div>
  );
}
