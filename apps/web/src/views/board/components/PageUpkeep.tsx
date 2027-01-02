import { t } from "@lingui/core/macro";
import { addDays, format, isThisYear, parseISO } from "date-fns";
import { HiOutlineArrowPath, HiOutlineClock } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { isLate } from "@kan/shared/upkeep";

import type { Page } from "~/hooks/usePageSaver";
import { useLocalisation } from "~/hooks/useLocalisation";

type Upkeep = NonNullable<Page["upkeep"]>;

const MONDAY = new Date(2024, 0, 1);

/**
 * Fork addition. Which agent brings a page up to date and when it does so next,
 * or that it is late.
 */
export default function PageUpkeep({ upkeep }: { upkeep: Upkeep }) {
  const { dateLocale: locale } = useLocalisation();
  const { every, day, until, job } = upkeep;
  const agent = upkeep.agent?.name ?? t`An agent`;
  const dueAt = upkeep.dueAt ? new Date(upkeep.dueAt) : null;
  const when = (date: Date) =>
    format(date, isThisYear(date) ? "EEE d MMM, p" : "EEE d MMM yyyy, p", {
      locale,
    });
  const often = () => {
    if (every === "hour") return t`${agent} updates this page every hour`;
    if (every === "day") return t`${agent} updates this page every day`;
    if (every === "weekday") return t`${agent} updates this page on weekdays`;
    if (every === "month") return t`${agent} updates this page every month`;
    const weekday = format(addDays(MONDAY, (day ?? 1) - 1), "EEEE", { locale });
    return t`${agent} updates this page every ${weekday}`;
  };

  if (!upkeep.agent)
    return (
      <Line icon={<HiOutlineClock />} isLate>
        {t`The agent that updated this page was removed. Nobody updates it now.`}
      </Line>
    );
  if (!dueAt) {
    const last = until ? format(parseISO(until), "PP", { locale }) : "";
    return (
      <Line icon={<HiOutlineArrowPath />} title={job}>
        {t`${agent} updated this page until ${last}`}
      </Line>
    );
  }
  const due = when(dueAt);
  if (isLate(every, dueAt))
    return (
      <Line icon={<HiOutlineClock />} title={job} isLate>
        {t`Late. ${agent} was due to update this page ${due}`}
      </Line>
    );
  return (
    <Line icon={<HiOutlineArrowPath />} title={job}>
      {often()}. {t`Next: ${due}`}
    </Line>
  );
}

const Line = ({
  icon,
  title,
  isLate,
  children,
}: {
  icon: React.ReactNode;
  /** What it does each time. */
  title?: string;
  isLate?: boolean;
  children: React.ReactNode;
}) => (
  <p
    title={title}
    className={twMerge(
      "-mt-4 mb-5 flex items-start gap-1.5 text-xs leading-4 text-light-900 dark:text-dark-900 [&>svg]:mt-px [&>svg]:h-3.5 [&>svg]:w-3.5 [&>svg]:shrink-0",
      isLate && "font-medium text-amber-700 dark:text-amber-400",
    )}
  >
    {icon}
    <span className="min-w-0">{children}</span>
  </p>
);
