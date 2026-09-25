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
 * Every UTC offset actually in use, in minutes east of UTC, each with a
 * representative IANA zone and a hint on the ones a WoW roster will mostly be
 * picking from.
 *
 * Not generated from a loop over whole hours: real offsets include the half-
 * and quarter-hour ones, and somebody in Adelaide or Kathmandu picking the
 * nearest hour is exactly the sort of quiet wrongness this field exists to
 * prevent.
 *
 * The zone is representative and nothing more. An offset maps to many zones —
 * UTC-05:00 is New York in winter and Chicago in summer and Bogota all year —
 * so this names one of them to make the choice legible, and the offset stays
 * the thing anybody compares on.
 */
const OFFSETS: { minutes: number; zone: string; hint?: string }[] = [
  { minutes: -720, zone: "Etc/GMT+12" },
  { minutes: -660, zone: "Pacific/Pago_Pago" },
  { minutes: -600, zone: "Pacific/Honolulu", hint: "Hawaii" },
  { minutes: -570, zone: "Pacific/Marquesas" },
  { minutes: -540, zone: "America/Anchorage", hint: "Alaska" },
  { minutes: -480, zone: "America/Los_Angeles", hint: "Pacific" },
  { minutes: -420, zone: "America/Denver", hint: "Mountain" },
  { minutes: -360, zone: "America/Chicago", hint: "Central" },
  { minutes: -300, zone: "America/New_York", hint: "Eastern" },
  { minutes: -240, zone: "America/Halifax" },
  { minutes: -210, zone: "America/St_Johns" },
  { minutes: -180, zone: "America/Sao_Paulo", hint: "Brazil" },
  { minutes: -120, zone: "Atlantic/South_Georgia" },
  { minutes: -60, zone: "Atlantic/Azores" },
  { minutes: 0, zone: "Europe/London", hint: "UK / Portugal" },
  { minutes: 60, zone: "Europe/Berlin", hint: "Central Europe" },
  { minutes: 120, zone: "Europe/Helsinki", hint: "Eastern Europe" },
  { minutes: 180, zone: "Europe/Moscow", hint: "Moscow" },
  { minutes: 210, zone: "Asia/Tehran" },
  { minutes: 240, zone: "Asia/Dubai" },
  { minutes: 270, zone: "Asia/Kabul" },
  { minutes: 300, zone: "Asia/Karachi" },
  { minutes: 330, zone: "Asia/Kolkata", hint: "India" },
  { minutes: 345, zone: "Asia/Kathmandu" },
  { minutes: 360, zone: "Asia/Dhaka" },
  { minutes: 390, zone: "Asia/Yangon" },
  { minutes: 420, zone: "Asia/Bangkok" },
  { minutes: 480, zone: "Asia/Singapore" },
  { minutes: 525, zone: "Australia/Eucla" },
  { minutes: 540, zone: "Asia/Tokyo", hint: "Korea / Japan" },
  { minutes: 570, zone: "Australia/Adelaide" },
  { minutes: 600, zone: "Australia/Sydney", hint: "Sydney" },
  { minutes: 630, zone: "Australia/Lord_Howe" },
  { minutes: 660, zone: "Pacific/Noumea" },
  { minutes: 720, zone: "Pacific/Auckland", hint: "New Zealand" },
  { minutes: 765, zone: "Pacific/Chatham" },
  { minutes: 780, zone: "Pacific/Apia" },
  { minutes: 840, zone: "Pacific/Kiritimati" },
];

const formatOffset = (minutes: number) => {
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
};

const offsetLabel = (o: (typeof OFFSETS)[number]) =>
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
 * The region shown beside the offset. Derived, never typed.
 *
 * While the selection still matches the browser, this is the browser's own
 * zone — the most accurate answer available, and the one that gets daylight
 * saving right. Once somebody overrides the offset, the browser's zone is by
 * definition wrong for them, so it falls back to the representative zone for
 * whatever they picked.
 */
const zoneForOffset = (minutes: number) =>
  minutes === guessOffset()
    ? guessZone() || OFFSETS.find((o) => o.minutes === minutes)?.zone || ""
    : (OFFSETS.find((o) => o.minutes === minutes)?.zone ?? "");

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
  utcOffset,
  availability,
}: {
  uid: string;
  utcOffset?: number;
  availability?: Availability;
}) {
  const [offset, setOffset] = useState<number>(utcOffset ?? guessOffset());
  const [nights, setNights] = useState<string[]>(availability?.nights ?? []);
  const [from, setFrom] = useState(availability?.from ?? "20:00");
  const [to, setTo] = useState(availability?.to ?? "23:00");
  const [note, setNote] = useState(availability?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // Only adopt server state while the control is still untouched, so a save
  // round-tripping back does not clobber what is being edited.
  useEffect(() => {
    if (typeof utcOffset === "number") setOffset((o) => (o === guessOffset() ? utcOffset : o));
  }, [utcOffset]);

  // Follows the dropdown rather than being stored separately, so the two can
  // never disagree.
  const zone = zoneForOffset(offset);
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
          timezone: zone,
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
          <input value={zone} readOnly tabIndex={-1} aria-label="Timezone region" className="tz-zone" />
          <select value={offset} onChange={(e) => setOffset(Number(e.target.value))} aria-label="UTC offset">
            {OFFSETS.map((o) => (
              <option key={o.minutes} value={o.minutes}>
                {offsetLabel(o)}
              </option>
            ))}
          </select>
        </div>
        <span className="account-fine">
          Set the offset yourself — it starts from your browser, which a VPN will get wrong. The region follows it
          and is only there to make the choice readable; the offset is what the roster gets compared on.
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
