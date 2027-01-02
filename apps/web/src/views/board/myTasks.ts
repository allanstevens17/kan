import {
  compareAsc,
  compareDesc,
  endOfDay,
  endOfWeek,
  isBefore,
  startOfDay,
} from "date-fns";

import type { ForYouTasksDtoOutput } from "@kan/api-client/hooks";

// Fork addition: how My tasks puts what has your name on it in order.

export type Task = ForYouTasksDtoOutput["tasks"][number];
export type WaitingPage = ForYouTasksDtoOutput["pages"][number];

export const taskKey = (task: Pick<Task, "type" | "publicId">) =>
  `${task.type}:${task.publicId}`;

export const taskGroups = ["late", "today", "week", "later", "none"] as const;
export type TaskGroup = (typeof taskGroups)[number];

export const groupOf = (
  { dueDate }: Pick<Task, "dueDate">,
  now: Date,
  weekStartsOn: 0 | 1 | 6,
): TaskGroup => {
  if (!dueDate) return "none";
  const due = new Date(dueDate);
  if (isBefore(due, startOfDay(now))) return "late";
  if (due <= endOfDay(now)) return "today";
  return due <= endOfWeek(now, { weekStartsOn }) ? "week" : "later";
};

export const taskSorts = ["date", "newest", "board", "title"] as const;
export type TaskSort = (typeof taskSorts)[number];

export const isTaskSort = (value: unknown): value is TaskSort =>
  taskSorts.includes(value as TaskSort);

/** Within its group. What is equal goes by date, then the oldest first. */
export const sortTasks = (tasks: Task[], sort: TaskSort, locale?: string) => {
  const byText = new Intl.Collator(locale, { numeric: true }).compare;
  const byDate = (a: Task, b: Task) =>
    a.dueDate && b.dueDate
      ? compareAsc(new Date(a.dueDate), new Date(b.dueDate))
      : Number(!a.dueDate) - Number(!b.dueDate);
  const first = {
    date: () => 0,
    newest: (a: Task, b: Task) =>
      compareDesc(new Date(a.createdAt), new Date(b.createdAt)),
    board: (a: Task, b: Task) => byText(a.board.name, b.board.name),
    title: (a: Task, b: Task) => byText(a.title, b.title),
  }[sort];
  return [...tasks].sort(
    (a, b) =>
      first(a, b) ||
      byDate(a, b) ||
      compareAsc(new Date(a.createdAt), new Date(b.createdAt)),
  );
};

export interface TaskFilter {
  /** Public IDs. Every board when empty, as with the other one. */
  boards: string[];
  kinds: string[];
}

export const filterTasks = <T extends Pick<Task, "type" | "board">>(
  tasks: T[],
  { boards, kinds }: TaskFilter,
) =>
  tasks.filter(
    ({ type, board }) =>
      (!boards.length || boards.includes(board.publicId)) &&
      (!kinds.length || kinds.includes(type)),
  );

/** What was checked off here, or unchecked again, until you leave. */
export type Checked = ReadonlyMap<string, { task: Task; isDone: boolean }>;

/**
 * The list with what was just checked off still on it, so a slip can be undone
 * and nothing jumps.
 */
export const withChecked = (tasks: Task[], checked: Checked) => [
  ...tasks
    .filter((task) => !checked.has(taskKey(task)))
    .map((task) => ({ task, isDone: false })),
  ...checked.values(),
];
