import { useEffect, useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { firestore } from "../../lib/firebase";

export const DAYS = [
  { key: "mon", label: "Mon", weekday: true },
  { key: "tue", label: "Tue", weekday: true },
  { key: "wed", label: "Wed", weekday: true },
  { key: "thu", label: "Thu", weekday: true },
  { key: "fri", label: "Fri", weekday: true },
  { key: "sat", label: "Sat", weekday: false },
  { key: "sun", label: "Sun", weekday: false },
] as const;

export type DayKey = (typeof DAYS)[number]["key"];
export interface Slot {
  from: string;
  to: string;
}

export interface Availability {
  days?: Partial<Record<DayKey, Slot[]>>;
  note?: string;
  /** Superseded by `days`; see toDays. */
  nights?: string[];
  from?: string;
  to?: string;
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

type DayMap = Record<DayKey, Slot[]>;

const emptyDays = (): DayMap =>
  Object.fromEntries(DAYS.map((d) => [d.key, [] as Slot[]])) as DayMap;

/**
 * Read stored availability, in either shape.
 *
 * The first version was one window applied to every night you ticked, which
 * could not say "weekday afternoons and again after nine" — a single evening
 * block is not how most people's week actually looks. Anything saved under the
 * old shape is read as one window on each night it covered, so nobody loses
 * what they already entered.
 */
const toDays = (a?: Availability): DayMap => {
  const days = emptyDays();
  if (!a) return days;

  if (a.days) {
    for (const d of DAYS) {
      const slots = a.days[d.key];
      if (Array.isArray(slots)) {
        days[d.key] = slots
          .filter((s) => s && typeof s.from === "string" && typeof s.to === "string")
          .map((s) => ({ from: s.from, to: s.to }));
      }
    }
    return days;
  }

  if (Array.isArray(a.nights) && a.from && a.to) {
    for (const night of a.nights) {
      if (night in days) days[night as DayKey] = [{ from: a.from, to: a.to }];
    }
  }
  return days;
};

/** 21:00–00:00 is a real answer, and it is not a mistake. */
const crossesMidnight = (s: Slot) => s.to <= s.from;

const defaultSlot = (existing: number): Slot =>
  existing === 0 ? { from: "20:00", to: "23:00" } : { from: "21:00", to: "00:00" };

/**
 * "9:00 PM" the way somebody would say it, not the way an input stores it.
 * Whole hours drop their minutes, because "9pm" is shorter than "9:00pm" and
 * says the same thing.
 */
const clockLabel = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  if (Number.isNaN(h)) return t;
  const meridiem = h >= 12 ? "pm" : "am";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hour}:${String(m).padStart(2, "0")}${meridiem}` : `${hour}${meridiem}`;
};

/**
 * 1pm–4pm reads better as 1–4pm; 9pm–12am has to keep both.
 *
 * No "+1d" here, unlike the editor: am/pm already makes a window that runs past
 * midnight obvious, where the editor's 24-hour inputs make 21:00–00:00 look
 * like somebody typed it wrong.
 */
const slotLabel = (slot: Slot) => {
  const from = clockLabel(slot.from);
  const to = clockLabel(slot.to);
  const meridiem = from.slice(-2);
  return to.endsWith(meridiem) ? `${from.slice(0, -2)}–${to}` : `${from}–${to}`;
};

const sameSlots = (a: Slot[], b: Slot[]) =>
  a.length === b.length && a.every((s, i) => s.from === b[i].from && s.to === b[i].to);

/**
 * Collapse the week into as few lines as it honestly needs.
 *
 * Five identical weekdays are one line, not five. Runs are only merged when
 * they are actually adjacent and actually identical, so the summary can never
 * claim an availability somebody did not enter.
 */
const summarise = (days: DayMap): { when: string; times: string }[] => {
  const out: { when: string; times: string }[] = [];
  let run: (typeof DAYS)[number][] = [];

  const flush = () => {
    if (!run.length) return;
    const slots = days[run[0].key];
    const when =
      run.length === 1
        ? run[0].label
        : run.length === 2
          ? `${run[0].label} & ${run[1].label}`
          : `${run[0].label}–${run[run.length - 1].label}`;
    out.push({ when, times: slots.map(slotLabel).join(", ") });
    run = [];
  };

  for (const d of DAYS) {
    const slots = days[d.key];
    if (!slots.length) {
      flush();
      continue;
    }
    if (run.length && sameSlots(days[run[0].key], slots)) run.push(d);
    else {
      flush();
      run = [d];
    }
  }
  flush();
  return out;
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
      for (const d of DAYS) if (days[d.key].length) stored[d.key] = days[d.key];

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
