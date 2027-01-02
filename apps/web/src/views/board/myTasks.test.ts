import { describe, expect, it } from "vitest";

import type { Task } from "./myTasks";
import {
  filterTasks,
  groupOf,
  sortTasks,
  taskKey,
  withChecked,
} from "./myTasks";

// A Wednesday.
const now = new Date(2030, 4, 15, 14, 30);
const at = (day: number, hour = 12) =>
  new Date(2030, 4, day, hour).toISOString();

const task = (title: string, more: Partial<Task> = {}): Task => ({
  type: "card",
  publicId: title,
  title,
  dueDate: null,
  createdAt: at(1),
  card: { publicId: title, title, cardNumber: 1, listName: "To do" },
  board: { publicId: "b1", name: "Sales" },
  ...more,
});
const titles = (tasks: Task[]) => tasks.map(({ title }) => title);

describe("groupOf", () => {
  const group = (dueDate: string | null, weekStartsOn: 0 | 1 | 6 = 1) =>
    groupOf({ dueDate }, now, weekStartsOn);

  it("goes by the day, not the hour", () => {
    expect(group(at(14, 23))).toBe("late");
    expect(group(at(15, 0))).toBe("today");
    expect(group(at(15, 23))).toBe("today");
    expect(group(at(16, 0))).toBe("week");
    expect(group(null)).toBe("none");
  });

  it("ends the week where the workspace does", () => {
    // Sunday the 19th.
    expect(group(at(19), 1)).toBe("week");
    expect(group(at(19), 0)).toBe("later");
    expect(group(at(18), 6)).toBe("later");
    expect(group(at(20), 1)).toBe("later");
  });
});

describe("sortTasks", () => {
  const tasks = [
    task("b 10", { createdAt: at(3), board: { publicId: "b2", name: "Ads" } }),
    task("a", { dueDate: at(20), createdAt: at(2) }),
    task("b 9", { dueDate: at(16), createdAt: at(4) }),
  ];

  it("puts the first due first, and those without a date last", () => {
    expect(titles(sortTasks(tasks, "date"))).toEqual(["b 9", "a", "b 10"]);
  });

  it("can go by age, board or title", () => {
    expect(titles(sortTasks(tasks, "newest"))).toEqual(["b 9", "b 10", "a"]);
    expect(titles(sortTasks(tasks, "board"))).toEqual(["b 10", "b 9", "a"]);
    expect(titles(sortTasks(tasks, "title"))).toEqual(["a", "b 9", "b 10"]);
  });
});

it("filters by board and by what it is", () => {
  const tasks = [
    task("card"),
    task("step", { type: "step" }),
    task("other", { board: { publicId: "b2", name: "Ads" } }),
  ];
  expect(filterTasks(tasks, { boards: [], kinds: [] })).toHaveLength(3);
  expect(titles(filterTasks(tasks, { boards: ["b1"], kinds: [] }))).toEqual([
    "card",
    "step",
  ]);
  expect(
    titles(filterTasks(tasks, { boards: ["b1"], kinds: ["step"] })),
  ).toEqual(["step"]);
});

it("keeps what was checked off, once, until it is unchecked and back", () => {
  const first = task("first");
  const second = task("second");
  const rows = (tasks: Task[], isDone: boolean) =>
    withChecked(tasks, new Map([[taskKey(first), { task: first, isDone }]]))
      .map((row) => `${row.task.title} ${row.isDone ? "done" : "open"}`)
      .sort();

  // Before and after the list was read again without it.
  expect(rows([first, second], true)).toEqual(["first done", "second open"]);
  expect(rows([second], true)).toEqual(["first done", "second open"]);
  expect(rows([first, second], false)).toEqual(["first open", "second open"]);
});
