import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import {
  HiCheck,
  HiOutlineArrowsUpDown,
  HiOutlineCheckCircle,
  HiOutlineViewColumns,
} from "react-icons/hi2";
import { IoFilterOutline } from "react-icons/io5";

import type { TaskSort } from "../myTasks";
import Button from "~/components/Button";
import CheckboxDropdown from "~/components/CheckboxDropdown";
import Dropdown from "~/components/Dropdown";
import { useMyTasks } from "~/hooks/useForYou";
import { taskSorts } from "../myTasks";
import { clearTaskFilter, useTaskFilter } from "../useTaskFilter";
import { FilterCount } from "./Filters";

const sortName = (sort: TaskSort) =>
  ({
    date: t`Due date`,
    newest: t`Newest first`,
    board: t`Board`,
    title: t`Title`,
  })[sort];

const labelClass = "hidden sm:inline @max-[800px]/board-header:sr-only";

/** Fork addition. Which of My tasks to show, and in which order. */
export default function TaskFilters({
  boardPublicId,
}: {
  boardPublicId: string;
}) {
  const router = useRouter();
  const { data } = useMyTasks(boardPublicId);
  const { filter, toggle, isFiltered, sort, setSort } = useTaskFilter();

  const boards = [
    ...new Map(
      [...(data?.pages ?? []), ...(data?.tasks ?? [])].map(({ board }) => [
        board.publicId,
        // Its own pages are found without it.
        "isForYou" in board && board.isForYou ? null : board.name,
      ]),
    ),
  ].flatMap(([key, value]) =>
    value === null
      ? []
      : [{ key, value, selected: filter.boards.includes(key) }],
  );

  // Nothing to sort or filter.
  if (!isFiltered && !data?.tasks.length && !data?.pages.length) return null;

  return (
    <>
      <Dropdown
        ariaLabel={t`Sort by`}
        buttonClassName="h-8 w-auto gap-2 px-2.5 text-xs font-semibold text-light-950 dark:text-dark-950"
        items={taskSorts.map((option) => ({
          label: sortName(option),
          icon:
            option === sort ? (
              <HiCheck />
            ) : (
              <span className="h-3 w-3" aria-hidden="true" />
            ),
          action: () => setSort(option),
        }))}
      >
        <HiOutlineArrowsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
        <span className={labelClass}>{sortName(sort)}</span>
      </Dropdown>
      <div className="relative">
        <CheckboxDropdown
          position="right"
          groups={[
            {
              key: "boards",
              label: t`Boards`,
              icon: <HiOutlineViewColumns size={16} />,
              items: boards.sort((a, b) => a.value.localeCompare(b.value)),
              selectedCount: filter.boards.length,
            },
            {
              key: "kinds",
              label: t`Cards or steps`,
              icon: <HiOutlineCheckCircle size={16} />,
              items: [
                {
                  key: "card",
                  value: t`Cards`,
                  selected: filter.kinds.includes("card"),
                },
                {
                  key: "step",
                  value: t`Checklist steps`,
                  selected: filter.kinds.includes("step"),
                },
              ],
              selectedCount: filter.kinds.length,
            },
          ]}
          handleSelect={(group, { key }) =>
            void toggle(group === "boards" ? "boards" : "kinds", key)
          }
          onClear={isFiltered ? () => void clearTaskFilter(router) : undefined}
        >
          <Button variant="quiet" size="sm">
            <span className="flex items-center gap-2">
              <IoFilterOutline />
              <span className={labelClass}>{t`Filter`}</span>
            </span>
          </Button>
          <FilterCount count={filter.boards.length + filter.kinds.length} />
        </CheckboxDropdown>
      </div>
    </>
  );
}
