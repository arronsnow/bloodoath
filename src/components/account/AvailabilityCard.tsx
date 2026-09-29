import { useEffect, useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { firestore } from "../../lib/firebase";
import {
  DAYS,
  OFFSETS,
  crossesMidnight,
  defaultSlot,
  formatOffset,
  guessOffset,
  offsetLabel,
  summarise,
  toDays,
  zoneForOffset,
  type Availability,
  type DayKey,
  type DayMap,
  type Slot,
} from "../../lib/availability";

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
  const [days, setDays] = useState<DayMap>(() => toDays(availability));
  const [note, setNote] = useState(availability?.note ?? "");
  const [touched, setTouched] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  // Only adopt server state while the control is still untouched, so a save
  // round-tripping back does not clobber what is being edited.
  useEffect(() => {
    if (typeof utcOffset === "number") setOffset((o) => (o === guessOffset() ? utcOffset : o));
  }, [utcOffset]);

  useEffect(() => {
    if (!touched && availability) {
      setDays(toDays(availability));
      setNote(availability.note ?? "");
    }
  }, [availability, touched]);

  // Follows the dropdown rather than being stored separately, so the two can
  // never disagree.
  const zone = zoneForOffset(offset);

  const edit = (fn: (draft: DayMap) => void) => {
    setTouched(true);
    setDays((d) => {
      const next: DayMap = { ...d };
      for (const day of DAYS) next[day.key] = d[day.key].map((s) => ({ ...s }));
      fn(next);
      return next;
    });
  };

  const addSlot = (key: DayKey) => edit((d) => d[key].push(defaultSlot(d[key].length)));
  const removeSlot = (key: DayKey, i: number) => edit((d) => d[key].splice(i, 1));
  const setSlot = (key: DayKey, i: number, patch: Partial<Slot>) =>
    edit((d) => {
      d[key][i] = { ...d[key][i], ...patch };
    });

  /*
   * Most people's week is the same shape five days running, and typing the
   * same two windows out five times is how a form stops getting filled in.
   */
  const copyTo = (key: DayKey, targets: readonly DayKey[]) =>
    edit((d) => {
      for (const t of targets) if (t !== key) d[t] = d[key].map((s) => ({ ...s }));
    });

  const weekdayKeys = DAYS.filter((d) => d.weekday).map((d) => d.key);
  const allKeys = DAYS.map((d) => d.key);
  const anySlots = DAYS.some((d) => days[d.key].length);

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      // Only days with windows are stored, so a day nobody set reads as absent
      // rather than as an empty promise.
      const stored: Partial<Record<DayKey, Slot[]>> = {};
      for (const d of DAYS) {
        // Sorted on the way out as well as the way in, so what is stored is
        // already in the order anybody reading it expects.
        if (days[d.key].length) stored[d.key] = [...days[d.key]].sort((a, b) => a.from.localeCompare(b.from));
      }

      await setDoc(
        doc(firestore(), "members", uid),
        {
          timezone: zone,
          utcOffset: offset,
          availability: { days: stored, note: note.trim() },
        },
        { merge: true },
      );
      setMsg("Saved.");
      setTouched(false);
      setEditing(false);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not save that.");
    } finally {
      setBusy(false);
    }
  }

  const summary = summarise(days);

  /*
   * Collapsed by default. Seven days of time inputs is a tall card, and it sat
   * above Characters — so the price of a control most people touch once was
   * pushing the roster half a page down for everybody, every visit.
   */
  if (!editing) {
    return (
      <section className="account-card">
        <div className="card-head">
          <h2>Availability</h2>
          <button className="btn btn-ghost" type="button" onClick={() => setEditing(true)}>
            {anySlots ? "Edit" : "Set availability"}
          </button>
        </div>

        {anySlots ? (
          <>
            <dl className="avail-summary">
              {summary.map((line) => (
                <div key={line.when}>
                  <dt>{line.when}</dt>
                  <dd>{line.times}</dd>
                </div>
              ))}
            </dl>
            <span className="account-fine">
              {formatOffset(offset)} · {zone}
            </span>
          </>
        ) : (
          <p className="account-note">
            Nothing set yet. Raid nights get decided with the roster, so this is how you get a say.
          </p>
        )}
        {msg && <span className="account-fine">{msg}</span>}
      </section>
    );
  }

  return (
    <section className="account-card avail-edit">
      <h2>Availability</h2>
      <p className="account-note">
        Raid nights get set with the roster, so this is how you get a say. Officers see the overlap, not your
        calendar.
      </p>

      <div className="field full">
        Timezone
        <div className="tz-row">
          <input value={zone} readOnly tabIndex={-1} aria-label="Timezone region" className="tz-zone" />
          <select
            value={offset}
            onChange={(e) => {
              setTouched(true);
              setOffset(Number(e.target.value));
            }}
            aria-label="UTC offset"
          >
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
        When you are around
        <div className="day-rows">
          {DAYS.map((d) => {
            const slots = days[d.key];
            return (
              <div className={slots.length ? "day-row on" : "day-row"} key={d.key}>
                <div className="day-name">{d.label}</div>

                <div className="day-slots">
                  {slots.length === 0 && <span className="account-fine day-empty">Not around</span>}

                  {slots.map((s, i) => (
                    <div className="slot" key={i}>
                      <input
                        type="time"
                        value={s.from}
                        aria-label={`${d.label} start`}
                        onChange={(e) => setSlot(d.key, i, { from: e.target.value })}
                      />
                      <span className="slot-dash">–</span>
                      <input
                        type="time"
                        value={s.to}
                        aria-label={`${d.label} end`}
                        onChange={(e) => setSlot(d.key, i, { to: e.target.value })}
                      />
                      <div className="slot-foot">
                        {crossesMidnight(s) && (
                          <span className="account-fine slot-next" title="Runs past midnight into the next day">
                            +1d
                          </span>
                        )}
                        <button
                          className="slot-remove"
                          type="button"
                          aria-label={`Remove this ${d.label} time`}
                          onClick={() => removeSlot(d.key, i)}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}

                  <div className="day-actions">
                    <button className="linkish" type="button" onClick={() => addSlot(d.key)}>
                      + Add a time
                    </button>
                    {slots.length > 0 && (
                      <>
                        <button
                          className="linkish"
                          type="button"
                          title={`Copy ${d.label} to Monday through Friday`}
                          onClick={() => copyTo(d.key, weekdayKeys)}
                        >
                          Copy to weekdays
                        </button>
                        <button
                          className="linkish"
                          type="button"
                          title={`Copy ${d.label} to every day`}
                          onClick={() => copyTo(d.key, allKeys)}
                        >
                          Copy to all
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <span className="account-fine">
          Add as many windows a day as you need — an afternoon and an evening are two separate answers, not an
          average of the two. A window ending earlier than it starts runs past midnight.
        </span>
      </div>

      <label className="field full">
        Anything else
        <input
          value={note}
          onChange={(e) => {
            setTouched(true);
            setNote(e.target.value);
          }}
          maxLength={140}
          placeholder="Every other week, or flexible if I get notice…"
        />
      </label>

      <div className="admin-row-footer">
        <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save availability"}
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          disabled={busy}
          onClick={() => {
            // Drop the edits rather than keeping them staged invisibly behind a
            // collapsed card, where the next save would write them by surprise.
            setDays(toDays(availability));
            setNote(availability?.note ?? "");
            setTouched(false);
            setEditing(false);
            setMsg("");
          }}
        >
          Cancel
        </button>
        {msg && <span className="account-fine">{msg}</span>}
      </div>
    </section>
  );
}
