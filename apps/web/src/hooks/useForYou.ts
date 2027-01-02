import type { QueryClient } from "@tanstack/react-query";
import { useRouter } from "next/router";
import { plural, t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";

import type { ForYouCountsDtoOutput } from "@kan/api-client/hooks";
import {
  getForYou,
  getGetForYouPeopleQueryKey,
  useGetForYouCounts,
  useGetForYouPeople,
  useGetForYouTasks,
} from "@kan/api-client/hooks";

import { useWorkspace } from "~/providers/workspace";
import { formatToArray } from "~/utils/helpers";

// Fork addition: what the For you areas are read and kept up to date with.

/** What it holds can change on any board, and only the open one is followed. */
const TASKS_INTERVAL_MS = 30_000;
const COUNTS_INTERVAL_MS = 60_000;
/** Several changes right after each other are read once. */
const SETTLE_MS = 400;

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Reads the lists and the numbers of every area that is on screen again. */
export const refreshForYou = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({
    predicate: ({ queryKey: [url] }) =>
      typeof url === "string" && url.startsWith("/for-you/"),
  });

export function useMyTasks(boardPublicId: string, enabled = true) {
  return useGetForYouTasks(
    boardPublicId,
    { timeZone: timeZone() },
    {
      query: {
        enabled,
        refetchInterval: TASKS_INTERVAL_MS,
        select: (res) => res.data,
      },
    },
  );
}

/** After anything is changed from here, such as the date of an open card. */
export function useRefreshAfterChanges() {
  const queryClient = useQueryClient();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = queryClient.getMutationCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "success") return;
      clearTimeout(timer);
      timer = setTimeout(() => void refreshForYou(queryClient), SETTLE_MS);
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [queryClient]);
}

type Counts = ForYouCountsDtoOutput["results"][number];

export const totalOf = (counts: Counts | undefined) =>
  counts ? counts.pages + counts.late + counts.today : 0;

/** What the number is made of. */
export const countsText = ({ pages, late, today }: Counts) =>
  [
    late && t`${late} late`,
    today && t`${today} due today`,
    pages &&
      plural(pages, {
        one: "# page with questions",
        other: "# pages with questions",
      }),
  ]
    .filter(Boolean)
    .join(", ");

/** What needs you now, by workspace. */
export function useForYouCounts() {
  const { data } = useGetForYouCounts(
    { timeZone: timeZone() },
    {
      query: {
        refetchInterval: COUNTS_INTERVAL_MS,
        select: (res) => res.data.results,
      },
    },
  );
  return useCallback(
    (workspacePublicId: string) =>
      data?.find((row) => row.workspacePublicId === workspacePublicId),
    [data],
  );
}

/** Whose areas you can open here, yours among them. */
export function useAreas() {
  const router = useRouter();
  const { workspace } = useWorkspace();
  const { data: people = [] } = useGetForYouPeople(workspace.publicId, {
    query: {
      enabled: !!workspace.publicId,
      select: (res) => res.data.results,
    },
  });
  const [boardId] = formatToArray(router.query.boardId);
  return {
    people,
    own: people.find(({ isYou }) => isYou),
    /** The one on screen, if it is one. */
    current: boardId
      ? people.find(({ boardPublicId }) => boardPublicId === boardId)
      : undefined,
  };
}

/** Finds someone's area, and makes it if nobody opened it before. */
export function useFindArea() {
  const queryClient = useQueryClient();
  return useCallback(
    async (workspacePublicId: string, memberPublicId: string) => {
      const { data } = await getForYou(workspacePublicId, {
        member: memberPublicId,
      });
      void queryClient.invalidateQueries({
        queryKey: getGetForYouPeopleQueryKey(workspacePublicId),
      });
      return data.boardPublicId;
    },
    [queryClient],
  );
}
