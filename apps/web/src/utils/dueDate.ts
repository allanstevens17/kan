import type { Locale } from "date-fns";
import { format, isBefore, isSameYear, startOfDay } from "date-fns";

export const formatDueDate = (date: Date, locale: Locale) =>
  format(date, isSameYear(date, new Date()) ? "do MMM" : "do MMM yyyy", {
    locale,
  });

/** Green once done, red when late. Nothing for the rest. */
export const dueDateClass = (date: Date, isDone: boolean) => {
  if (isDone) return "text-green-700 dark:text-green-400";
  if (isBefore(date, startOfDay(new Date())))
    return "text-red-600 dark:text-red-400";
  return undefined;
};
