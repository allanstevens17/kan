import type { QueryClient } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";

import type { getPage } from "@kan/api-client/hooks";
import {
  getGetPageQueryKey,
  getGetPageVersionsQueryKey,
  getPage as loadPage,
  restorePageVersion,
  savePage,
} from "@kan/api-client/hooks";

import type { PageSaver } from "~/utils/pageSaver";
import { createPageSaver } from "~/utils/pageSaver";

type PageResponse = Awaited<ReturnType<typeof getPage>>;
export type Page = PageResponse["data"];

// Kept when a page closes, so what was typed last still gets saved, and is
// still there if it couldn't be.
const savers = new Map<string, PageSaver>();

const hasUnsaved = () => [...savers.values()].some((saver) => saver.isDirty());
const saveAll = () => savers.forEach((saver) => void saver.flush());

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (event) => {
    if (!hasUnsaved()) return;
    saveAll();
    event.preventDefault();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveAll();
  });
}

function saverOf(page: Page, queryClient: QueryClient) {
  const existing = savers.get(page.publicId);
  if (existing) return existing;

  const { publicId } = page;
  const queryKey = getGetPageQueryKey(publicId);
  const keep = ({ data }: { data: Page }) => {
    queryClient.setQueryData<PageResponse>(
      queryKey,
      (old) => old && { ...old, data },
    );
    void queryClient.invalidateQueries({
      queryKey: getGetPageVersionsQueryKey(publicId),
    });
    return data;
  };
  const saver = createPageSaver(page, {
    save: async (input) => {
      await queryClient.cancelQueries({ queryKey });
      return keep(await savePage(publicId, input));
    },
    load: async () => (await loadPage(publicId)).data,
    restore: async (versionPublicId) =>
      keep(await restorePageVersion(publicId, versionPublicId)),
  });
  savers.set(publicId, saver);
  return saver;
}

/** Saves what was typed on a page so far, if anything. */
export const flushPage = async (publicId: string) =>
  savers.get(publicId)?.flush();

/** Fork addition. Saves a page by itself while it is written. */
export function usePageSaver(page: Page) {
  const queryClient = useQueryClient();
  const [saver] = useState(() => saverOf(page, queryClient));
  const state = useSyncExternalStore(
    saver.subscribe,
    saver.getState,
    saver.getState,
  );

  useEffect(() => saver.receive(page), [saver, page]);
  useEffect(() => () => void saver.flush(), [saver]);

  return { ...state, saver };
}
