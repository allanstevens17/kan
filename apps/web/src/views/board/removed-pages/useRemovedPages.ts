import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";

import {
  getGetRemovedBoardTabsQueryKey,
  useDeleteRemovedPage,
  useRestoreBoardTab,
} from "@kan/api-client/hooks";

import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";

interface RemovedPage {
  publicId: string;
  name: string | null;
}

/** Fork addition. What can be done to a page that was removed from a board. */
export function useRemovedPages(boardPublicId: string) {
  const queryClient = useQueryClient();
  const boardCache = useBoardCache();
  const { showPopup } = usePopup();

  const mutation = {
    onError: (error: Error) =>
      showPopup({
        header: t`Unable to change the page`,
        message: error.message || t`Please try again.`,
        icon: "error",
      }),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: getGetRemovedBoardTabsQueryKey(boardPublicId),
      }),
  };
  const restore = useRestoreBoardTab({ mutation });
  const remove = useDeleteRemovedPage({ mutation });

  return {
    bringBack: ({ publicId, name }: RemovedPage) =>
      restore.mutate(
        { boardPublicId, tab: publicId },
        {
          onSuccess: ({ data }) => {
            boardCache.patchTabs(boardPublicId, data.results);
            showPopup({
              header: t`${name ?? ""} is back`,
              message: t`It is the last tab on the board.`,
              icon: "success",
            });
          },
        },
      ),
    deleteForGood: ({ publicId }: RemovedPage) =>
      remove.mutate({ boardPublicId, pagePublicId: publicId }),
  };
}
