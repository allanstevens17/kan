import type { ReactNode } from "react";
import Link from "next/link";
import { t } from "@lingui/core/macro";

import { PageHead } from "~/components/PageHead";

export const archiveHeaderClass =
  "px-2 pb-2 text-left text-xs font-medium whitespace-nowrap text-light-900 dark:text-dark-900";
export const archiveRowClass =
  "group/row h-14 transition-colors hover:bg-light-200 dark:hover:bg-dark-100";

/** What was taken off a board: its archived cards, its removed pages. */
export function ArchivePage({
  title,
  boardName,
  boardHref,
  aside,
  children,
}: {
  title: string;
  boardName: string | undefined;
  boardHref: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <PageHead title={`${title} | ${boardName ?? t`Board`}`} />
      <div className="m-auto h-full max-w-[1100px] p-6 px-5 md:px-28 md:py-12">
        <div className="mb-8 flex w-full flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={boardHref}
              className="block h-5 truncate text-xs text-light-900 hover:text-light-1000 dark:text-dark-900 dark:hover:text-dark-1000"
            >
              {boardName}
            </Link>
            <h1 className="font-bold tracking-tight text-neutral-900 sm:text-base dark:text-dark-1000">
              {title}
            </h1>
          </div>
          {aside}
        </div>
        {children}
      </div>
    </>
  );
}

export function ArchiveEmpty({
  icon,
  title,
  hint,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col items-center py-20">
      <span className="text-light-800 dark:text-dark-800 [&>svg]:h-7 [&>svg]:w-7">
        {icon}
      </span>
      <p className="mt-3 mb-1 text-sm font-medium text-light-1000 dark:text-dark-1000">
        {title}
      </p>
      {hint && (
        <p className="text-center text-xs text-light-900 dark:text-dark-900">
          {hint}
        </p>
      )}
    </div>
  );
}

export function ArchiveSkeletonRows({ columns }: { columns: number }) {
  return [0, 1, 2].map((key) => (
    <tr key={key} className="h-14">
      <td className="w-full max-w-0 px-2" colSpan={columns}>
        <div className="h-3 w-[180px] animate-pulse rounded-xs bg-light-200 dark:bg-dark-200" />
      </td>
    </tr>
  ));
}
