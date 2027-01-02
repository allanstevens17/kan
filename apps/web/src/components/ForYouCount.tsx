import { twMerge } from "tailwind-merge";

import type { useForYouCounts } from "~/hooks/useForYou";
import { countsText, totalOf } from "~/hooks/useForYou";

/** Fork addition. How much needs you now in a workspace, if anything. */
export default function ForYouCount({
  counts,
  className,
}: {
  counts: ReturnType<ReturnType<typeof useForYouCounts>>;
  className?: string;
}) {
  const total = totalOf(counts);
  if (!counts || !total) return null;

  return (
    <span
      title={countsText(counts)}
      className={twMerge(
        "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-light-300 px-1.5 text-[11px] leading-none font-semibold text-light-1000 tabular-nums dark:bg-dark-300 dark:text-dark-1000",
        className,
      )}
    >
      {total > 99 ? "99+" : total}
    </span>
  );
}
