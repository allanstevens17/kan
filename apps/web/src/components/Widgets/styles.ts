/** Fork addition. What widgets have in common. */
export const mutedClass = "text-xs leading-5 text-light-900 dark:text-dark-900";

export const boxClass =
  "min-w-0 rounded-lg border border-light-400 dark:border-dark-400";

/** In this order, never around again. Checked for people who see few colors. */
export const seriesColor = (place: number) => `var(--series-${place + 1})`;

export const toneTextClass = {
  neutral: "text-light-950 dark:text-dark-950",
  good: "text-green-700 dark:text-green-400",
  warning: "text-amber-700 dark:text-amber-400",
  bad: "text-red-700 dark:text-red-400",
};

export const toneDotClass = {
  neutral: "bg-light-800 dark:bg-dark-800",
  good: "bg-(--tone-good)",
  warning: "bg-(--tone-warning)",
  bad: "bg-(--tone-bad)",
};
