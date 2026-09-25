import { useEffect, useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { firestore } from "../../lib/firebase";

export const NIGHTS = [
  { key: "mon", label: "Mon" },
  { key: "tue", label: "Tue" },
  { key: "wed", label: "Wed" },
  { key: "thu", label: "Thu" },
  { key: "fri", label: "Fri" },
  { key: "sat", label: "Sat" },
  { key: "sun", label: "Sun" },
] as const;

export interface Availability {
  nights?: string[];
  from?: string;
  to?: string;
  note?: string;
}

/**
 * Every UTC offset actually in use, in minutes east of UTC, with a hint on the
 * ones a WoW roster will mostly be picking from.
 *
 * Not generated from a loop over whole hours: real offsets include the
 * half- and quarter-hour ones, and somebody in Adelaide or Kathmandu picking
 * the nearest hour is exactly the sort of quiet wrongness this field exists to
 * prevent.
 */
const OFFSETS: { minutes: number; hint?: string }[] = [
  { minutes: -720 },
  { minutes: -660 },
  { minutes: -600, hint: "Hawaii" },
  { minutes: -570 },
  { minutes: -540, hint: "Alaska" },
  { minutes: -480, hint: "Pacific" },
  { minutes: -420, hint: "Mountain" },
  { minutes: -360, hint: "Central" },
  { minutes: -300, hint: "Eastern" },
  { minutes: -240 },
  { minutes: -210 },
  { minutes: -180, hint: "Brazil" },
  { minutes: -120 },
  { minutes: -60 },
  { minutes: 0, hint: "UK / Portugal" },
  { minutes: 60, hint: "Central Europe" },
  { minutes: 120, hint: "Eastern Europe" },
  { minutes: 180, hint: "Moscow" },
  { minutes: 210 },
  { minutes: 240 },
  { minutes: 270 },
  { minutes: 300 },
  { minutes: 330, hint: "India" },
  { minutes: 345 },
  { minutes: 360 },
  { minutes: 390 },
  { minutes: 420 },
  { minutes: 480 },
  { minutes: 525 },
  { minutes: 540, hint: "Korea / Japan" },
  { minutes: 570 },
  { minutes: 600, hint: "Sydney" },
  { minutes: 630 },
  { minutes: 660 },
  { minutes: 720, hint: "New Zealand" },
  { minutes: 765 },
  { minutes: 780 },
  { minutes: 840 },
];

const formatOffset = (minutes: number) => {
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
};

const offsetLabel = (o: { minutes: number; hint?: string }) =>
  o.hint ? `${formatOffset(o.minutes)} · ${o.hint}` : formatOffset(o.minutes);

/** Whatever the browser already knows, so nobody hunts through a timezone list. */
const guessZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    return "";
  }
};

/**
 * The browser's current offset, as a starting point only.
 *
 * getTimezoneOffset() counts minutes *behind* UTC, so it is negated here to
 * match the convention everybody actually writes: New York in summer is -240,
 * printed as UTC-04:00.
 */
const guessOffset = () => {
  try {
    const guess = -new Date().getTimezoneOffset();
    return OFFSETS.some((o) => o.minutes === guess) ? guess : 0;
  } catch {
    return 0;
  }
};

/**
 * When a member can actually raid.
 *
 * The guild's own FAQ says raid nights get settled with the roster once people
 * are hitting 60 — this is the data that decision needs. Without it the answer
 * comes from whoever happens to be in Discord when the question is asked.
 *
 * Stored on the member doc and deliberately *not* mirrored to the public
 * profile: it is guild business, not something to publish to the internet.
 */
export default function AvailabilityCard({
  uid,
  timezone,
  utcOffset,
  availability,
}: {
  uid: string;
  timezone?: string;
  utcOffset?: number;
  availability?: Availability;
}) {
  const [zone, setZone] = useState(timezone ?? "");
  const [offset, setOffset] = useState<number>(utcOffset ?? guessOffset());
  const [nights, setNights] = useState<string[]>(availability?.nights ?? []);
  const [from, setFrom] = useState(availability?.from ?? "20:00");
  const [to, setTo] = useState(availability?.to ?? "23:00");
  const [note, setNote] = useState(availability?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // Only adopt server state while the field is still untouched, so a save
  // round-tripping back does not clobber what is being edited.
  useEffect(() => setZone((z) => z || timezone || guessZone()), [timezone]);
  useEffect(() => {
    if (typeof utcOffset === "number") setOffset((o) => (o === guessOffset() ? utcOffset : o));
  }, [utcOffset]);
  useEffect(() => {
    if (availability?.nights) setNights((n) => (n.length ? n : availability.nights!));
  }, [availability]);

  const toggle = (key: string) =>
    setNights((n) => (n.includes(key) ? n.filter((k) => k !== key) : [...n, key]));

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      await setDoc(
        doc(firestore(), "members", uid),
        {
          timezone: zone.trim(),
          utcOffset: offset,
          availability: {
            // Kept in week order regardless of click order, so officers reading
            // a roster see Mon–Sun rather than whatever sequence was tapped.
            nights: NIGHTS.filter((d) => nights.includes(d.key)).map((d) => d.key),
            from,
            to,
            note: note.trim(),
          },
        },
        { merge: true },
      );
      setMsg("Saved.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save that.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="account-card">
      <h2>Availability</h2>
      <p className="account-note">
        Raid nights get set with the roster, so this is how you get a say. Officers see the overlap, not your
        calendar.
      </p>

      <div className="field full">
        Timezone
        <div className="tz-row">
          <input
            value={zone}
            onChange={(e) => setZone(e.target.value)}
            placeholder="America/New_York"
            spellCheck={false}
            aria-label="Timezone region"
          />
          <select value={offset} onChange={(e) => setOffset(Number(e.target.value))} aria-label="UTC offset">
            {OFFSETS.map((o) => (
              <option key={o.minutes} value={o.minutes}>
                {offsetLabel(o)}
              </option>
            ))}
          </select>
        </div>
        <span className="account-fine">
          Both start from your browser, which a VPN will get wrong — set the offset yourself. It is what the roster
          gets compared on.
        </span>
      </div>

      <div className="field full">
        Nights you could raid
        <div className="seg night-seg">
          {NIGHTS.map((d) => (
            <label key={d.key}>
              <input type="checkbox" checked={nights.includes(d.key)} onChange={() => toggle(d.key)} />
              <span>{d.label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="time-range">
        <label className="field">
          Usually from
          <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="field">
          Until
          <input type="time" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      <label className="field full">
        Anything else
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={140}
          placeholder="Every other week, or free after 9 on weekends…"
        />
      </label>

      <div className="admin-row-footer">
        <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save availability"}
        </button>
        {msg && <span className="account-fine">{msg}</span>}
      </div>
    </section>
  );
}
