import { t } from "@lingui/core/macro";
import { HiCalendarDays, HiOutlineViewColumns } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { Tooltip } from "~/components/Tooltip";

export type BoardView = "board" | "calendar";

interface ViewToggleProps {
  view: BoardView;
  onChange: (view: BoardView) => void;
}

const ViewToggle = ({ view, onChange }: ViewToggleProps) => {
  const baseButtonClasses =
    "flex items-center rounded-[5px] px-2.5 py-1.5 transition-colors";
  const activeClasses =
    "bg-light-200 text-light-1000 dark:bg-dark-300 dark:text-dark-1000";
  const inactiveClasses =
    "text-light-900 hover:text-light-1000 dark:text-dark-900 dark:hover:text-dark-1000";

  return (
    <div className="hidden items-center gap-0.5 rounded-md border border-light-600 bg-light-50 p-0.5 md:flex dark:border-dark-600 dark:bg-dark-50">
      <Tooltip content={t`Lists`}>
        <button
          type="button"
          aria-label={t`Lists`}
          aria-pressed={view === "board"}
          onClick={() => onChange("board")}
          className={twMerge(
            baseButtonClasses,
            view === "board" ? activeClasses : inactiveClasses,
          )}
        >
          <HiOutlineViewColumns className="h-4 w-4" />
        </button>
      </Tooltip>
      <Tooltip content={t`Calendar`}>
        <button
          type="button"
          aria-label={t`Calendar`}
          aria-pressed={view === "calendar"}
          onClick={() => onChange("calendar")}
          className={twMerge(
            baseButtonClasses,
            view === "calendar" ? activeClasses : inactiveClasses,
          )}
        >
          <HiCalendarDays className="h-4 w-4" />
        </button>
      </Tooltip>
    </div>
  );
};

export default ViewToggle;
