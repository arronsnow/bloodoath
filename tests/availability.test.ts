import { describe, expect, it } from "vitest";
import {
  DAYS,
  MINUTES_IN_WEEK,
  coverage,
  coversMinute,
  intervalsIn,
  summarise,
  toDays,
  type DayMap,
  type RosterMember,
} from "../src/lib/availability";

const day = (index: number) => DAYS[index].key;

const week = (entries: Partial<Record<string, { from: string; to: string }[]>>): DayMap =>
  toDays({ days: entries as never });

/** Minute of the week, counted from Monday 00:00. */
const at = (dayIndex: number, hour: number, minute = 0) => dayIndex * 1440 + hour * 60 + minute;

const member = (name: string, offset: number, days: DayMap): RosterMember => ({
  uid: name,
  name,
  offset,
  days,
});

describe("moving a week between timezones", () => {
  it("leaves a window alone when the viewer shares the offset", () => {
    const days = week({ [day(1)]: [{ from: "20:00", to: "23:00" }] });
    const got = intervalsIn(days, -300, -300);
    expect(got).toEqual([{ start: at(1, 20), end: at(1, 23) }]);
  });

  it("shifts a window by the difference between the two offsets", () => {
    // Entered as Tuesday 8pm in New York, read in London: 1am Wednesday.
    const days = week({ [day(1)]: [{ from: "20:00", to: "23:00" }] });
    expect(intervalsIn(days, -300, 0)).toEqual([{ start: at(2, 1), end: at(2, 4) }]);
  });

  it("does not pretend two people are free at once when they are not", () => {
    /*
     * The whole reason this screen converts anything. Both of these say
     * "Tuesday 8pm to 11pm" in their own words, seventeen hours apart. A grid
     * that stacked them in one column would report an overlap that does not
     * exist.
     */
    const sameWords = week({ [day(1)]: [{ from: "20:00", to: "23:00" }] });
    const newYork = member("newYork", -300, sameWords);
    const sydney = member("sydney", 600, sameWords);

    const grid = coverage([newYork, sydney], -300);
    expect(Math.max(...grid.flat())).toBe(1);

    // And each is present at their own hour, once converted.
    expect(grid[1][20]).toBe(1); // New York's Tuesday evening
    // Sydney's Tuesday 20:00 (+10) is Tuesday 10:00 UTC, so Tuesday 05:00 here.
    expect(grid[1][5]).toBe(1);
  });

  it("counts a real overlap as an overlap", () => {
    const newYork = member("newYork", -300, week({ [day(1)]: [{ from: "20:00", to: "23:00" }] }));
    // 11am Wednesday in Sydney is 8pm Tuesday in New York.
    const sydney = member("sydney", 600, week({ [day(2)]: [{ from: "11:00", to: "13:00" }] }));

    const grid = coverage([newYork, sydney], -300);
    expect(grid[1][20]).toBe(2);
  });

  it("wraps a window that runs off the end of Sunday back to Monday", () => {
    const days = week({ [day(6)]: [{ from: "23:00", to: "01:00" }] });
    const got = intervalsIn(days, 0, 0);
    expect(got).toEqual([
      { start: 0, end: 60 },
      { start: at(6, 23), end: MINUTES_IN_WEEK },
    ]);
  });

  it("treats an end that is not after the start as running past midnight", () => {
    const days = week({ [day(0)]: [{ from: "21:00", to: "00:00" }] });
    const [span] = intervalsIn(days, 0, 0);
    expect(span).toEqual({ start: at(0, 21), end: at(1, 0) });
    expect(coversMinute([span], at(0, 23, 30))).toBe(true);
    expect(coversMinute([span], at(1, 0, 30))).toBe(false);
  });

  it("samples on the half hour, so a window starting at 20:30 counts for 8pm", () => {
    const days = week({ [day(0)]: [{ from: "20:30", to: "23:00" }] });
    const grid = coverage([member("late", 0, days)], 0);
    expect(grid[0][20]).toBe(1);
    expect(grid[0][19]).toBe(0);
  });
});

describe("summarising a week", () => {
  it("merges adjacent identical days and leaves gaps alone", () => {
    const slots = [{ from: "13:00", to: "16:00" }];
    expect(summarise(week({ [day(0)]: slots, [day(1)]: slots, [day(2)]: slots }))).toEqual([
      { when: "Mon–Wed", times: "1–4pm" },
    ]);
    // Monday and Wednesday are identical but not adjacent, so they stay apart.
    expect(summarise(week({ [day(0)]: slots, [day(2)]: slots }))).toEqual([
      { when: "Mon", times: "1–4pm" },
      { when: "Wed", times: "1–4pm" },
    ]);
  });

  it("keeps both meridiems only when they differ", () => {
    expect(summarise(week({ [day(0)]: [{ from: "13:00", to: "16:00" }] }))[0].times).toBe("1–4pm");
    expect(summarise(week({ [day(0)]: [{ from: "21:00", to: "00:00" }] }))[0].times).toBe("9pm–12am");
  });
});

describe("reading what members already saved", () => {
  it("migrates the old one-window-per-night shape", () => {
    const days = toDays({ nights: ["tue", "thu"], from: "20:00", to: "23:00" });
    expect(days.tue).toEqual([{ from: "20:00", to: "23:00" }]);
    expect(days.thu).toEqual([{ from: "20:00", to: "23:00" }]);
    expect(days.mon).toEqual([]);
  });

  it("puts a day's windows in chronological order, not entry order", () => {
    const days = toDays({
      days: { mon: [{ from: "20:00", to: "23:00" }, { from: "09:00", to: "18:00" }] } as never,
    });
    expect(days.mon.map((s) => s.from)).toEqual(["09:00", "20:00"]);
  });

  it("reads an empty or missing availability as nobody being around", () => {
    expect(DAYS.every((d) => toDays(undefined)[d.key].length === 0)).toBe(true);
    expect(DAYS.every((d) => toDays({})[d.key].length === 0)).toBe(true);
  });
});
