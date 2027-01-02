import { useRouter } from "next/router";
import { plural, t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";

import type { UpdateBoardTabDto } from "@kan/api-client/hooks";
import {
  getGetGitHubFileQueryKey,
  getGetRemovedBoardTabsQueryKey,
  useAddGitHubFileToBoard,
  useCreatePage,
  useRemoveBoardTab,
  useUpdateBoardTab,
} from "@kan/api-client/hooks";

import type { Place, TreePage } from "./tree";
import type { PageActions } from "~/views/board/boardTabs";
import { tabName } from "~/components/TabLink";
import { useCopy } from "~/hooks/useCopy";
import { flushPage } from "~/hooks/usePageSaver";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { PAGES_URL } from "~/utils/pageUrl";
import { MAX_TAB_NAME_LENGTH } from "~/views/board/boardTabs";
import { branchOf, isAt, withMoved } from "./tree";
import { usePagesCache } from "./usePagesArea";

export const MOVE_PAGE = "MOVE_PAGE";

/** Fork addition. What can be done to the pages in a workspace's tree. */
export function useTreeActions({
  workspacePublicId,
  boardPublicId,
  pages,
  openPageId,
}: {
  workspacePublicId: string;
  /** The area's own ID. */
  boardPublicId: string;
  pages: TreePage[];
  openPageId: string | undefined;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const cache = usePagesCache(workspacePublicId);
  const { openModal } = useModal();
  const { showPopup } = usePopup();
  const copyText = useCopy();

  const onError = (error: Error) => {
    void cache.invalidate();
    showPopup({
      header: t`Unable to change the pages`,
      message: error.message || t`Please try again.`,
      icon: "error",
    });
  };
  const mutation = {
    onMutate: cache.cancel,
    onSuccess: ({ data }: { data: { results: TreePage[] } }) => {
      cache.patch(data.results);
      void queryClient.invalidateQueries({
        queryKey: getGetRemovedBoardTabsQueryKey(boardPublicId),
      });
    },
    onError,
  };
  const createPage = useCreatePage({ mutation: { onError } });
  // Whoever chooses the file is told what is wrong with it.
  const addFile = useAddGitHubFileToBoard();
  const updatePage = useUpdateBoardTab({ mutation });
  const removePage = useRemoveBoardTab({ mutation });

  const go = (publicId?: string) =>
    router.push(publicId ? `${PAGES_URL}/${publicId}` : PAGES_URL);

  const update = (
    page: TreePage,
    data: UpdateBoardTabDto,
    next = pages.map((other) =>
      other.publicId === page.publicId ? { ...page, ...data } : other,
    ),
  ) => {
    cache.patch(next);
    updatePage.mutate({ boardPublicId, tab: page.publicId, data });
  };

  const showNew = async (
    page: Pick<TreePage, "publicId" | "name" | "type"> & {
      isNarrow?: boolean;
    },
    place: Place,
  ) => {
    const added: TreePage = {
      isNarrow: false,
      isPublic: false,
      isDefault: false,
      shortName: null,
      parentPublicId: null,
      ...page,
    };
    cache.patch(withMoved([...pages, added], page.publicId, place));
    void cache.invalidate();
    await go(page.publicId);
  };

  const shared: PageActions = {
    removeLabel: t`Remove page`,
    rename: (page, name) => update(page, { name }),
    setNarrow: (page, isNarrow) => update(page, { isNarrow }),
    duplicate: async (page) => {
      // So the copy has what was typed last.
      await flushPage(page.publicId);
      createPage.mutate(
        {
          boardPublicId,
          data: {
            name: t`${tabName(page)} (copy)`.slice(0, MAX_TAB_NAME_LENGTH),
            copyOf: page.publicId,
          },
        },
        {
          onSuccess: ({ data }) =>
            void showNew(
              { ...data, type: "page" },
              { parentPublicId: page.parentPublicId, after: page.publicId },
            ),
        },
      );
    },
    copyLink: (page) =>
      copyText(`${window.location.origin}${PAGES_URL}/${page.publicId}`, {
        header: t`Link copied`,
        message: tabName(page),
      }),
    moveTo: {
      label: t`Move to...`,
      open: (page) => openModal(MOVE_PAGE, page.publicId),
    },
    remove: (page) => {
      const along = branchOf(pages, page.publicId);
      const count = along.length - 1;
      const name = tabName(page);
      const isOpen = along.some(({ publicId }) => publicId === openPageId);
      removePage.mutate(
        { boardPublicId, tab: page.publicId },
        {
          onSuccess: () => {
            if (isOpen) void go(page.parentPublicId ?? undefined);
            showPopup({
              header: t`${name} was removed from Pages`,
              message: count
                ? plural(count, {
                    one: "# page under it went along. You can bring them back from Removed pages, below the tree.",
                    other:
                      "# pages under it went along. You can bring them back from Removed pages, below the tree.",
                  })
                : t`You can bring it back from Removed pages, below the tree.`,
              icon: "success",
            });
          },
        },
      );
    },
  };

  return {
    ...shared,

    place: (page: TreePage, place: Place) => {
      if (isAt(pages, page.publicId, place)) return;
      const { parentPublicId, after, isFirst } = place;
      update(
        page,
        after
          ? { afterTab: after }
          : { parentPage: parentPublicId, ...(isFirst && { index: 0 }) },
        withMoved(pages, page.publicId, place),
      );
    },

    addPage: (
      parentPublicId: string | null,
      onAdded: (publicId: string) => void,
    ) =>
      createPage.mutate(
        {
          boardPublicId,
          data: { name: t`New page`, parentPage: parentPublicId },
        },
        {
          onSuccess: ({ data }) => {
            void showNew({ ...data, type: "page" }, { parentPublicId });
            onAdded(data.publicId);
          },
        },
      ),

    addFile: async (parentPublicId: string | null, url: string) => {
      const response = await addFile.mutateAsync({
        boardPublicId,
        data: { url, parentPage: parentPublicId },
      });
      const { publicId, title } = response.data;
      // Read already, to see whether it can be shown.
      queryClient.setQueryData(getGetGitHubFileQueryKey(publicId), response);
      await showNew(
        { publicId, name: title.slice(0, MAX_TAB_NAME_LENGTH), type: "file" },
        { parentPublicId },
      );
    },
  };
}
