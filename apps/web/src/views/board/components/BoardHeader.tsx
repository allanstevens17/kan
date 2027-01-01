import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import {
  HiOutlineChevronDoubleDown,
  HiOutlineChevronDoubleUp,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { useStoredFlag } from "~/hooks/useStoredFlag";

/** For what the header only states, such as that a board is a template. */
export const headerBadgeClass =
  "inline-flex h-8 cursor-default items-center gap-2 rounded-md bg-light-200 px-3 text-xs font-semibold whitespace-nowrap text-light-950 dark:bg-dark-200 dark:text-dark-950";

const areas =
  "[&>.title]:[grid-area:title] [&>.people]:[grid-area:people] [&>.tools]:[grid-area:tools] [&>.menu]:[grid-area:menu] [&>.tabs]:[grid-area:tabs]";

const layouts = {
  noTabs: "[grid-template-areas:'title_people_tools_menu']",
  // The tabs get a row of their own, as they always do on a narrow screen.
  narrow:
    "[grid-template-areas:'title_people_tools_menu'_'tabs_tabs_tabs_tabs']",
  // What acts on the cards joins the tabs.
  expanded:
    "@[860px]/board-header:[grid-template-areas:'title_people_people_menu'_'tabs_tools_tools_tools'] @[860px]/board-header:[&>.title]:text-[20px]",
  condensed:
    "@[860px]/board-header:grid-cols-[fit-content(16rem)_minmax(0,1fr)_auto_auto_auto] @[860px]/board-header:[grid-template-areas:'title_tabs_people_tools_menu'] @[860px]/board-header:[&>.tabs]:ml-1.5 @[860px]/board-header:[&>.tabs]:border-l @[860px]/board-header:[&>.tabs]:border-light-500 @[860px]/board-header:[&>.tabs]:pl-3.5 @[860px]/board-header:dark:[&>.tabs]:border-white/20",
};

/**
 * Fork addition. A board's header: one line when there is room, or two rows
 * for who prefers that. The choice is kept per browser, for all boards.
 */
export default function BoardHeader({
  title,
  people,
  tools,
  menu,
  tabs,
  hasBackground,
  canExpand,
}: {
  title: ReactNode;
  /** Who the board is for. */
  people: ReactNode;
  /** What acts on the cards. A page has none of it. */
  tools: ReactNode;
  menu?: ReactNode;
  tabs: ReactNode;
  hasBackground: boolean;
  canExpand: boolean;
}) {
  const [isStoredExpanded, setIsExpanded] = useStoredFlag(
    "kan_board-header-expanded",
  );
  const isExpanded = canExpand && isStoredExpanded;
  const Icon = isExpanded
    ? HiOutlineChevronDoubleUp
    : HiOutlineChevronDoubleDown;
  const toggleLabel = isExpanded ? t`Condense header` : t`Expand header`;

  return (
    // Parts hide by this container's width, not the window's, since the side
    // nav takes a varying share of the window.
    <div
      className={twMerge(
        "@container/board-header relative z-10",
        hasBackground && "board-chrome dark",
      )}
    >
      <div
        className={twMerge(
          // The side margins are the lists' own.
          "mb-3 grid w-full grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-x-2 gap-y-0.5 px-2.5 py-2 md:mb-4 md:px-8",
          areas,
          // An empty part leaves no gap behind.
          "[&>:empty]:-ml-2",
          !tabs
            ? layouts.noTabs
            : twMerge(
                layouts.narrow,
                isExpanded ? layouts.expanded : layouts.condensed,
              ),
          hasBackground && "bg-black/40 backdrop-blur-sm",
        )}
      >
        <div className="title min-w-0 text-[20px] leading-8 font-bold tracking-tight text-neutral-900 @[860px]/board-header:text-[18px] dark:text-dark-1000">
          {title}
        </div>
        <div className="people flex items-center justify-end gap-2">
          {people}
        </div>
        <div className="tools flex items-center justify-end gap-2">{tools}</div>
        <div className="menu flex items-center justify-end gap-1">
          {canExpand && tabs && (
            <button
              type="button"
              aria-label={toggleLabel}
              title={toggleLabel}
              onClick={() => setIsExpanded(!isExpanded)}
              className="hidden h-7 w-7 items-center justify-center rounded-[5px] text-light-900 outline-hidden hover:bg-light-200 focus-visible:ring-2 focus-visible:ring-light-700 @[860px]/board-header:flex dark:text-dark-900 dark:hover:bg-dark-200 dark:focus-visible:ring-dark-700"
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {menu}
        </div>
        {tabs && <div className="tabs min-w-0">{tabs}</div>}
      </div>
    </div>
  );
}
