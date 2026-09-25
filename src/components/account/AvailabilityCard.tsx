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

/** Whatever the browser already knows, so nobody hunts through a timezone list. */
const guessZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    return "";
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
  availability,
}: {
  uid: string;
  timezone?: string;
  availability?: Availability;
}) {
  const [zone, setZone] = useState(timezone ?? "");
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

      <label className="field full">
        Timezone
        <input
          value={zone}
          onChange={(e) => setZone(e.target.value)}
          placeholder="America/New_York"
          spellCheck={false}
        />
        <span className="account-fine">Pre-filled from your browser. Used to compare nights across the roster.</span>
      </label>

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
