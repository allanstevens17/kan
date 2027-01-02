import Link from "next/link";
import { t } from "@lingui/core/macro";
import { FaGithub } from "react-icons/fa";
import {
  HiOutlineCalendarDays,
  HiOutlineCheckCircle,
  HiOutlineDocumentText,
  HiOutlineViewColumns,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

const icons = {
  tasks: HiOutlineCheckCircle,
  board: HiOutlineViewColumns,
  calendar: HiOutlineCalendarDays,
  page: HiOutlineDocumentText,
  file: FaGithub,
};

/** What people add, as many as they like. The others are always there. */
export const isAdded = (tab: { type: keyof typeof icons }) =>
  tab.type === "page" || tab.type === "file";

/**
 * Board and Calendar have no name of their own until they are renamed. My tasks
 * never has.
 */
export const tabName = (tab: {
  type: keyof typeof icons;
  name: string | null;
}) =>
  tab.name ??
  (tab.type === "calendar"
    ? t`Calendar`
    : tab.type === "tasks"
      ? t`My tasks`
      : t`Board`);

/** What the tab itself says. A page can have a shorter name for it. */
export const tabLabel = (
  tab: Parameters<typeof tabName>[0] & { shortName?: string | null },
) => tab.shortName ?? tabName(tab);

export function TabIcon({
  type,
  className = "h-4 w-4 shrink-0",
}: {
  type: keyof typeof icons;
  className?: string;
}) {
  const Icon = icons[type];
  return <Icon className={className} aria-hidden="true" />;
}

export const tabClass = (isOpen: boolean) =>
  twMerge(
    "flex h-8 shrink-0 items-center rounded-md text-sm font-medium whitespace-nowrap",
    isOpen
      ? "bg-light-300 text-light-1000 dark:bg-dark-200 dark:text-dark-1000"
      : "text-light-900 hover:bg-light-200 hover:text-light-1000 dark:text-dark-900 dark:hover:bg-dark-200 dark:hover:text-dark-1000",
  );

/** Fork addition. One tab of a board. */
export default function TabLink({
  type,
  name,
  href,
  isOpen,
}: {
  type: keyof typeof icons;
  name: string;
  href: string;
  isOpen: boolean;
}) {
  return (
    <Link
      href={href}
      shallow
      draggable={false}
      aria-current={isOpen ? "page" : undefined}
      className="flex h-full items-center gap-1.5 rounded-md px-2.5 outline-hidden focus-visible:ring-2 focus-visible:ring-light-700 dark:focus-visible:ring-dark-700"
    >
      {/* A board can have many pages, and icons would use up the row. */}
      {!isAdded({ type }) && <TabIcon type={type} />}
      <span className="max-w-[16rem] truncate">{name}</span>
    </Link>
  );
}
