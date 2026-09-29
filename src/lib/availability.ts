/**
 * Availability: the shape of it, the timezone arithmetic, and the words for it.
 *
 * Shared because two screens need the same answers from different directions.
 * A member enters windows in their own local time; an officer has to read the
 * whole roster in one timezone to see where it overlaps. Both sides have to
 * agree on what "9pm Tuesday" means or the roster is quietly wrong, so the
 * conversion lives here once rather than twice.
 */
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
          .map((s) => ({ from: s.from, to: s.to }))
          // Chronological, not the order they happened to be typed in. An
          // afternoon listed after an evening reads as a mistake on a roster
          // somebody is scanning for overlap.
          .sort((a, b) => a.from.localeCompare(b.from));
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

// ---------------------------------------------------------------- roster ---

export const MINUTES_IN_WEEK = 7 * 24 * 60;

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return Number.isNaN(h) ? 0 : h * 60 + (m || 0);
};

export interface Interval {
  /** Minutes from Monday 00:00, in the frame the caller asked for. */
  start: number;
  end: number;
}

/** Wrap into the week and split anything that runs off the end of Sunday. */
const wrap = (start: number, end: number): Interval[] => {
  let s = ((start % MINUTES_IN_WEEK) + MINUTES_IN_WEEK) % MINUTES_IN_WEEK;
  let e = s + (end - start);
  if (e <= s) return [];
  const out: Interval[] = [];
  while (e > MINUTES_IN_WEEK) {
    out.push({ start: s, end: MINUTES_IN_WEEK });
    e -= MINUTES_IN_WEEK;
    s = 0;
  }
  out.push({ start: s, end: e });
  return out;
};

/**
 * One member's week, moved out of their local time and into `viewerOffset`.
 *
 * This is the whole point of storing an offset per member. Somebody in Sydney
 * saying "Tuesday 8pm" and somebody in New York saying "Tuesday 8pm" do not
 * overlap at all, and a roster that lines those two up as the same column is
 * worse than no roster — it looks like agreement.
 *
 * Windows are taken to UTC by subtracting the member's own offset, then into
 * the viewer's frame by adding theirs. A window can land on a different day
 * than it was entered on, which is correct and is exactly what an officer needs
 * to see.
 */
export const intervalsIn = (days: DayMap, memberOffset: number, viewerOffset: number): Interval[] => {
  const shift = viewerOffset - memberOffset;
  const out: Interval[] = [];

  DAYS.forEach((d, index) => {
    for (const slot of days[d.key]) {
      const from = toMinutes(slot.from);
      // An end that is not after the start means the window runs past midnight.
      const to = toMinutes(slot.to) + (toMinutes(slot.to) <= from ? 24 * 60 : 0);
      const base = index * 24 * 60;
      out.push(...wrap(base + from + shift, base + to + shift));
    }
  });

  return out.sort((a, b) => a.start - b.start);
};

export const coversMinute = (intervals: Interval[], minute: number) =>
  intervals.some((i) => minute >= i.start && minute < i.end);

export interface RosterMember {
  uid: string;
  name: string;
  offset: number;
  days: DayMap;
}

/**
 * How many people are free in each hour of the week, in the viewer's timezone.
 *
 * Counted on the half hour rather than the hour mark: a window running 20:30
 * to 23:00 covers most of the 20:00 hour, and sampling exactly on the hour
 * would score it as absent.
 */
export const coverage = (members: RosterMember[], viewerOffset: number): number[][] => {
  const weeks = members.map((m) => intervalsIn(m.days, m.offset, viewerOffset));
  return DAYS.map((_, day) =>
    Array.from({ length: 24 }, (_, hour) => {
      const minute = day * 24 * 60 + hour * 60 + 30;
      return weeks.reduce((n, w) => n + (coversMinute(w, minute) ? 1 : 0), 0);
    }),
  );
};

/** "8pm", "12am" — the hour labels down the side of the grid. */
export const hourLabel = (hour: number) => {
  const meridiem = hour >= 12 ? "pm" : "am";
  return `${hour % 12 === 0 ? 12 : hour % 12}${meridiem}`;
};

/**
 * The best runs of the week: contiguous hours where the most people are free.
 *
 * Ranked by how many people a run covers for its whole length, then by how long
 * it is — a three-hour window with four people beats a five-hour one with two,
 * because a raid needs everybody there at once and not in shifts.
 */
export const bestWindows = (grid: number[][], minLength = 2, take = 3) => {
  const runs: { day: number; from: number; to: number; count: number }[] = [];

  grid.forEach((hours, day) => {
    let start = 0;
    while (start < 24) {
      const count = hours[start];
      if (count < 1) {
        start++;
        continue;
      }
      let end = start;
      while (end + 1 < 24 && hours[end + 1] >= count) end++;
      if (end - start + 1 >= minLength) runs.push({ day, from: start, to: end + 1, count });
      start = end + 1;
    }
  });

  return runs
    .sort((a, b) => b.count - a.count || b.to - b.from - (a.to - a.from) || a.day - b.day)
    .slice(0, take);
};

export { OFFSETS, formatOffset, offsetLabel, guessOffset, guessZone, zoneForOffset, clockLabel, slotLabel, summarise, toDays, emptyDays, crossesMidnight, defaultSlot };
export type { DayMap };
