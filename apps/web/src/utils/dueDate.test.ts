import { addDays, addYears } from "date-fns";
import { enGB } from "date-fns/locale";
import { describe, expect, it } from "vitest";

import { dueDateClass, formatDueDate } from "./dueDate";

describe("formatDueDate", () => {
  it("leaves out this year, and no other", () => {
    const now = new Date();
    expect(formatDueDate(now, enGB)).not.toContain(String(now.getFullYear()));
    const next = addYears(now, 1);
    expect(formatDueDate(next, enGB)).toContain(String(next.getFullYear()));
  });
});

describe("dueDateClass", () => {
  it("is green once done, even when late", () => {
    expect(dueDateClass(addDays(new Date(), -3), true)).toContain("green");
    expect(dueDateClass(addDays(new Date(), 3), true)).toContain("green");
  });

  it("is red only from the day after", () => {
    expect(dueDateClass(addDays(new Date(), -1), false)).toContain("red");
    expect(dueDateClass(new Date(), false)).toBeUndefined();
  });
});
