import { describe, expect, it } from "vitest";

import type { UpkeepTimes } from "./upkeep";
import { isDue, isLate, nextDue } from "./upkeep";

const times = (more: Partial<UpkeepTimes>): UpkeepTimes => ({
  every: "day",
  day: null,
  time: "09:00",
  timeZone: "America/New_York",
  until: null,
  ...more,
});
const due = (more: Partial<UpkeepTimes>, doneAt: string) =>
  nextDue(times(more), new Date(doneAt))?.toISOString() ?? null;

describe("when a page is due next", () => {
  it.each<[string, Partial<UpkeepTimes>, string, string | null]>([
    [
      "the next morning",
      {},
      "2027-01-04T15:00:00Z",
      "2027-01-05T14:00:00.000Z",
    ],
    [
      "the same day, if done long before",
      {},
      "2027-01-04T08:00:00Z",
      "2027-01-04T14:00:00.000Z",
    ],
    [
      "not again, if done just before",
      {},
      "2027-01-04T13:30:00Z",
      "2027-01-05T14:00:00.000Z",
    ],
    [
      "an hour on",
      { every: "hour" },
      "2027-01-04T13:30:00Z",
      "2027-01-04T14:30:00.000Z",
    ],
    [
      "Monday after Friday",
      { every: "weekday" },
      "2027-01-08T15:00:00Z",
      "2027-01-11T14:00:00.000Z",
    ],
    [
      "next Friday",
      { every: "week", day: 5 },
      "2027-01-08T15:00:00Z",
      "2027-01-15T14:00:00.000Z",
    ],
    [
      "on a Sunday",
      { every: "week", day: 7 },
      "2027-01-08T15:00:00Z",
      "2027-01-10T14:00:00.000Z",
    ],
    [
      "the last day of a short month",
      { every: "month", day: 31 },
      "2027-02-01T15:00:00Z",
      "2027-02-28T14:00:00.000Z",
    ],
    [
      "the same hour after the clocks change",
      {},
      "2027-03-13T15:00:00Z",
      "2027-03-14T13:00:00.000Z",
    ],
    [
      "the day it is there, not in UTC",
      { timeZone: "Pacific/Auckland" },
      "2027-01-04T22:00:00Z",
      "2027-01-05T20:00:00.000Z",
    ],
    [
      "on the last day still",
      { until: "2027-01-05" },
      "2027-01-04T15:00:00Z",
      "2027-01-05T14:00:00.000Z",
    ],
    [
      "never after the last day",
      { until: "2027-01-04" },
      "2027-01-04T15:00:00Z",
      null,
    ],
  ])("is %s", (_what, more, doneAt, expected) => {
    expect(due(more, doneAt)).toBe(expected);
  });

  it("is there to do a little before it is due", () => {
    const due = new Date("2027-01-08T11:01:30Z");
    expect(isDue("hour", due, new Date("2027-01-08T11:00:00Z"))).toBe(true);
    expect(isDue("hour", due, new Date("2027-01-08T10:30:00Z"))).toBe(false);
  });

  it("is late only some hours after", () => {
    const dueAt = new Date("2027-01-05T14:00:00Z");
    expect(isLate("day", dueAt, new Date("2027-01-05T16:00:00Z"))).toBe(false);
    expect(isLate("day", dueAt, new Date("2027-01-05T17:01:00Z"))).toBe(true);
    expect(isLate("hour", dueAt, new Date("2027-01-05T15:30:00Z"))).toBe(true);
  });
});
