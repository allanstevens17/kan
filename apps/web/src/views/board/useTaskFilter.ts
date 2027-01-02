import type { NextRouter } from "next/router";
import { useRouter } from "next/router";
import { useMemo } from "react";

import type { TaskFilter, TaskSort } from "./myTasks";
import { useStoredChoice } from "~/hooks/useStoredFlag";
import { formatToArray } from "~/utils/helpers";
import { isTaskSort } from "./myTasks";

/** In the address, so it is still there after a reload or the back button. */
const setFilter = (router: NextRouter, filter: TaskFilter) => {
  const query = { ...router.query };
  delete query.boards;
  delete query.kinds;
  return router.replace(
    {
      pathname: router.pathname,
      query: {
        ...query,
        ...(filter.boards.length && { boards: filter.boards }),
        ...(filter.kinds.length && { kinds: filter.kinds }),
      },
    },
    undefined,
    { shallow: true, scroll: false },
  );
};

export const clearTaskFilter = (router: NextRouter) =>
  setFilter(router, { boards: [], kinds: [] });

/** Fork addition. What of My tasks to show, and in which order. */
export function useTaskFilter() {
  const router = useRouter();
  const [storedSort, setSort] = useStoredChoice("kan_my-tasks-sort");
  const { boards, kinds } = router.query;
  const filter = useMemo(
    () => ({ boards: formatToArray(boards), kinds: formatToArray(kinds) }),
    [boards, kinds],
  );

  return {
    filter,
    isFiltered: filter.boards.length + filter.kinds.length > 0,
    toggle: (key: keyof TaskFilter, value: string) =>
      setFilter(router, {
        ...filter,
        [key]: filter[key].includes(value)
          ? filter[key].filter((other) => other !== value)
          : [...filter[key], value],
      }),
    sort: (isTaskSort(storedSort) ? storedSort : "date") satisfies TaskSort,
    setSort: (sort: TaskSort) => setSort(sort),
  };
}
