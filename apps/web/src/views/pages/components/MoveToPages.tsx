import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";

import { useMovePageToPages } from "@kan/api-client/hooks";

import type { BoardTab } from "~/views/board/boardTabs";
import { tabName } from "~/components/TabLink";
import { flushPage } from "~/hooks/usePageSaver";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";
import { PAGES_URL } from "~/utils/pageUrl";
import { usePagesArea, usePagesCache } from "../usePagesArea";
import PlacePicker from "./PlacePicker";

/** Fork addition. Takes a page off its board and puts it in the tree. */
export default function MoveToPages({
  tab,
  boardPublicId,
  workspacePublicId,
}: {
  tab: BoardTab;
  boardPublicId: string;
  workspacePublicId: string;
}) {
  const router = useRouter();
  const boardCache = useBoardCache();
  const pagesCache = usePagesCache(workspacePublicId);
  const { showPopup } = usePopup();
  const { data: area } = usePagesArea(workspacePublicId);
  const name = tabName(tab);
  const move = useMovePageToPages({
    mutation: {
      onError: (error: Error) =>
        showPopup({
          header: t`Unable to move the page`,
          message: error.message || t`Please try again.`,
          icon: "error",
        }),
    },
  });

  return (
    <PlacePicker
      title={t`Move "${name}" to Pages`}
      intro={
        <>
          <p>
            {t`Everyone in this workspace will be able to find and read it there. Its text, history, comments and questions come along, and links to it keep working.`}
          </p>
          {tab.isPublic && (
            <p>{t`Visitors of this board will no longer see it.`}</p>
          )}
          <p>{t`A page can't be moved back to a board.`}</p>
        </>
      }
      pages={area?.results ?? []}
      onMove={async (parentPage) => {
        // So nothing that was typed last is saved after it has moved.
        await flushPage(tab.publicId);
        await move.mutateAsync({
          pagePublicId: tab.publicId,
          data: { parentPage },
        });
        void pagesCache.invalidate();
        await router.push(`${PAGES_URL}/${tab.publicId}`);
        void boardCache.invalidate(boardPublicId);
        showPopup({
          header: t`${name} is in Pages now`,
          message: t`Links to it on the board keep working.`,
          icon: "success",
        });
      }}
    />
  );
}
