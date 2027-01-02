import { useRouter } from "next/router";
import { arrayMove } from "@dnd-kit/sortable";
import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";

import type { PageDtoOutput, UpdateBoardTabDto } from "@kan/api-client/hooks";
import {
  getGetGitHubFileQueryKey,
  getGetRemovedBoardTabsQueryKey,
  useAddGitHubFileToBoard,
  useCreatePage,
  useRemoveBoardTab,
  useUpdateBoardTab,
} from "@kan/api-client/hooks";

import type { BoardTab } from "./boardTabs";
import { tabName } from "~/components/TabLink";
import { useCopy } from "~/hooks/useCopy";
import { flushPage } from "~/hooks/usePageSaver";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { defaultTab, MAX_TAB_NAME_LENGTH, tabUrl } from "./boardTabs";

export const MOVE_TO_PAGES = "MOVE_TO_PAGES";

/** Fork addition. What can be done to a board's tabs, wherever it is offered. */
export function useTabActions({
  boardPublicId,
  tabs,
  openTabId,
  isTemplate,
  canMoveToPages = false,
}: {
  boardPublicId: string;
  tabs: BoardTab[];
  openTabId: string | undefined;
  isTemplate: boolean;
  canMoveToPages?: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();
  const { openModal } = useModal();
  const copyText = useCopy();

  const onError = (error: Error) => {
    void boardCache.invalidate(boardPublicId);
    showPopup({
      header: t`Unable to change the tabs`,
      message: error.message || t`Please try again.`,
      icon: "error",
    });
  };
  const mutation = {
    onMutate: () => boardCache.cancel(boardPublicId),
    onSuccess: ({ data }: { data: { results: BoardTab[] } }) => {
      boardCache.patchTabs(boardPublicId, data.results);
      void queryClient.invalidateQueries({
        queryKey: getGetRemovedBoardTabsQueryKey(boardPublicId),
      });
    },
    onError,
  };
  const createPage = useCreatePage({ mutation: { onError } });
  // Whoever chooses the file is told what is wrong with it.
  const addFile = useAddGitHubFileToBoard();
  const updateTab = useUpdateBoardTab({ mutation });
  const removeTab = useRemoveBoardTab({ mutation });

  const go = (publicId: string, among = tabs) =>
    router.push(tabUrl(router.asPath, among, publicId), undefined, {
      shallow: true,
    });

  // Shown right away; what comes back replaces it.
  const update = (
    tab: BoardTab,
    data: UpdateBoardTabDto,
    next = tabs.map((other) =>
      other.publicId === tab.publicId ? { ...tab, ...data } : other,
    ),
  ) => {
    boardCache.patchTabs(boardPublicId, next);
    updateTab.mutate({ boardPublicId, tab: tab.publicId, data });
  };

  const showNew = (
    page: Pick<PageDtoOutput, "publicId" | "name" | "isPublic" | "isNarrow">,
    after = tabs.length - 1,
    type: "page" | "file" = "page",
  ) => {
    const { publicId, name, isPublic, isNarrow } = page;
    const next = [
      ...tabs.slice(0, after + 1),
      {
        publicId,
        type,
        name,
        shortName: null,
        isPublic,
        isNarrow,
        isDefault: false,
        parentPublicId: null,
      },
      ...tabs.slice(after + 1),
    ];
    boardCache.patchTabs(boardPublicId, next);
    void boardCache.invalidate(boardPublicId);
    void go(publicId, next);
  };

  return {
    rename: (tab: BoardTab, name: string) => update(tab, { name }),
    /** A page's own name stays. Left empty, its tab says that name again. */
    renameTab: (tab: BoardTab, label: string) => {
      if (tab.type !== "page") {
        if (label && label !== tabName(tab)) update(tab, { name: label });
        return;
      }
      const shortName = label && label !== tab.name ? label : null;
      if (shortName !== tab.shortName) update(tab, { shortName });
    },
    setPublic: (tab: BoardTab, isPublic: boolean) => update(tab, { isPublic }),
    setNarrow: (tab: BoardTab, isNarrow: boolean) => update(tab, { isNarrow }),

    isDefault: (tab: BoardTab) => defaultTab(tabs)?.publicId === tab.publicId,
    setDefault: (tab: BoardTab) => {
      const next = tabs.map((other) => ({
        ...other,
        isDefault: other.publicId === tab.publicId,
      }));
      // The address without a tab in it means another one from now on.
      const url = tabUrl(router.asPath, next, openTabId ?? tab.publicId);
      update(tab, { isDefault: true }, next);
      void router.replace(url, undefined, { shallow: true });
    },

    move: (from: number, to: number) => {
      const tab = tabs[from];
      if (!tab || from === to || to < 0 || to >= tabs.length) return;
      const next = arrayMove(tabs, from, to);
      const before = next[to - 1];
      const after = next[to + 1];
      update(
        tab,
        before
          ? { afterTab: before.publicId }
          : after
            ? { beforeTab: after.publicId }
            : { index: 0 },
        next,
      );
    },

    addPage: (onAdded: (publicId: string) => void) =>
      createPage.mutate(
        { boardPublicId, data: { name: t`New page` } },
        {
          onSuccess: ({ data: page }) => {
            showNew(page);
            onAdded(page.publicId);
          },
        },
      ),

    addFile: async (url: string) => {
      const response = await addFile.mutateAsync({
        boardPublicId,
        data: { url },
      });
      const { publicId, title } = response.data;
      // Read already, to see whether it can be shown.
      queryClient.setQueryData(getGetGitHubFileQueryKey(publicId), response);
      showNew(
        {
          publicId,
          name: title.slice(0, MAX_TAB_NAME_LENGTH),
          isPublic: false,
          isNarrow: false,
        },
        undefined,
        "file",
      );
    },

    duplicate: async (tab: BoardTab) => {
      // So the copy has what was typed last.
      await flushPage(tab.publicId);
      createPage.mutate(
        {
          boardPublicId,
          data: {
            name: t`${tabName(tab)} (copy)`.slice(0, MAX_TAB_NAME_LENGTH),
            copyOf: tab.publicId,
          },
        },
        { onSuccess: ({ data: page }) => showNew(page, tabs.indexOf(tab)) },
      );
    },

    copyLink: (tab: BoardTab) =>
      copyText(
        `${window.location.origin}/${isTemplate ? "templates" : "boards"}/${boardPublicId}?view=${tab.publicId}`,
        { header: t`Link copied`, message: tabName(tab) },
      ),

    moveTo: canMoveToPages
      ? {
          label: t`Move to Pages...`,
          open: (tab: BoardTab) => openModal(MOVE_TO_PAGES, tab.publicId),
        }
      : undefined,

    removeLabel: t`Remove tab`,
    remove: (tab: BoardTab) =>
      removeTab.mutate(
        { boardPublicId, tab: tab.publicId },
        {
          onSuccess: ({ data }) => {
            const next = defaultTab(data.results);
            if (next && tab.publicId === openTabId)
              void go(next.publicId, data.results);
            showPopup({
              header: t`${tabName(tab)} removed`,
              message: t`You can bring it back from Removed pages in the board's menu.`,
              icon: "success",
            });
          },
        },
      ),
  };
}
