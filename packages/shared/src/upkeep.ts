// Fork addition: how often an agent brings a page up to date, and when it is
// next due. Kan only keeps the time. The agent runs on a schedule of its own.

export const upkeepRhythms = [
  "hour",
  "day",
  "weekday",
  "week",
  "month",
] as const;
export type UpkeepRhythm = (typeof upkeepRhythms)[number];

export interface UpkeepTimes {
  every: UpkeepRhythm;
  /** The day of the week from 1, Monday, or of the month. */
  day: number | null;
  /** HH:mm there. */
  time: string;
  timeZone: string;
  /** The last day it is kept up, as yyyy-MM-dd. */
  until: string | null;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Done this long before it is due counts, for a schedule that runs early. */
const early = (every: UpkeepRhythm) =>
  every === "hour" ? 10 * MINUTE : 2 * HOUR;

/** How long after it was due a page is called late. */
export const lateAfter = (every: UpkeepRhythm) =>
  every === "hour" ? HOUR : 3 * HOUR;

/** What a clock on the wall shows there, as if it were UTC. */
const wallClock = (at: number, timeZone: string) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(at)
      .map(({ type, value }) => [type, Number(value)]),
  );
  return Date.UTC(
    parts.year ?? 0,
    (parts.month ?? 1) - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
};

/** When the clock there shows this. Twice, as the offset may change that day. */
const atWallClock = (wall: number, timeZone: string) => {
  let at = wall;
  for (let pass = 0; pass < 2; pass++) at += wall - wallClock(at, timeZone);
  return at;
};

const isItsDay = (day: Date, { every, day: wanted }: UpkeepTimes) => {
  const weekday = day.getUTCDay() || 7;
  if (every === "weekday") return weekday < 6;
  if (every === "week") return weekday === (wanted ?? 1);
  if (every === "month") {
    const last = new Date(
      Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0),
    ).getUTCDate();
    return day.getUTCDate() === Math.min(wanted ?? 1, last);
  }
  return true;
};

/** When it is due next, after it was last done. Null once that is over. */
export function nextDue(upkeep: UpkeepTimes, doneAt: Date): Date | null {
  const { every, timeZone, until } = upkeep;
  const after = doneAt.getTime() + early(every);
  const isOver = (at: number) =>
    !!until &&
    new Date(wallClock(at, timeZone)).toISOString().slice(0, 10) > until;

  if (every === "hour") {
    const due = doneAt.getTime() + HOUR;
    return isOver(due) ? null : new Date(due);
  }
  const [hours = 9, minutes = 0] = upkeep.time.split(":").map(Number);
  const midnight = Math.floor(wallClock(after, timeZone) / DAY) * DAY;
  // Two months hold at least one of every kind of day.
  for (let ahead = 0; ahead < 63; ahead++) {
    const day = midnight + ahead * DAY;
    if (!isItsDay(new Date(day), upkeep)) continue;
    const due = atWallClock(day + hours * HOUR + minutes * MINUTE, timeZone);
    if (due > after) return isOver(due) ? null : new Date(due);
  }
  return null;
}

/** From a little before, as an agent's schedule is never on the second. */
export const isDue = (every: UpkeepRhythm, dueAt: Date, now = new Date()) =>
  now.getTime() >= dueAt.getTime() - early(every);

export const isLate = (every: UpkeepRhythm, dueAt: Date, now = new Date()) =>
  now.getTime() > dueAt.getTime() + lateAfter(every);
