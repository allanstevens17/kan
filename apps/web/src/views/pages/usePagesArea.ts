import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import type { getPagesArea } from "@kan/api-client/hooks";
import {
  getGetPagesAreaQueryKey,
  useGetPagesArea,
} from "@kan/api-client/hooks";

import type { TreePage } from "./tree";
import { useStoredChoice } from "~/hooks/useStoredFlag";

type Response = Awaited<ReturnType<typeof getPagesArea>>;

/** Fork addition. A workspace's Pages area: its ID, and its pages in order. */
export const usePagesArea = (workspacePublicId: string) =>
  useGetPagesArea(workspacePublicId, {
    query: {
      enabled: !!workspacePublicId,
      select: (res) => res.data,
      retry: false,
    },
  });

/** Shows a change right away. What comes back replaces it. */
export function usePagesCache(workspacePublicId: string) {
  const queryClient = useQueryClient();
  const queryKey = getGetPagesAreaQueryKey(workspacePublicId);
  return {
    cancel: () => queryClient.cancelQueries({ queryKey }),
    patch: (pages: TreePage[]) =>
      queryClient.setQueryData<Response>(
        queryKey,
        (old) => old && { ...old, data: { ...old.data, results: pages } },
      ),
    invalidate: () => queryClient.invalidateQueries({ queryKey }),
  };
}

/** Which pages are folded, kept per browser. */
export function useFolded(workspacePublicId: string) {
  const [choice, choose] = useStoredChoice(
    `kan_pages-folded:${workspacePublicId}`,
  );
  const folded = useMemo(
    () => new Set((choice ?? "").split(",").filter(Boolean)),
    [choice],
  );
  const isFolded = useCallback((id: string) => folded.has(id), [folded]);
  const setFolded = useCallback(
    (ids: string[], isOn: boolean) => {
      const next = new Set(folded);
      for (const id of ids) {
        if (isOn) next.add(id);
        else next.delete(id);
      }
      if (next.size !== folded.size) choose([...next].join(","));
    },
    [folded, choose],
  );
  return { isFolded, setFolded };
}
