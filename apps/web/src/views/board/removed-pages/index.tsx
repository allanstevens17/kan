import { useParams } from "next/navigation";
import { plural, t } from "@lingui/core/macro";
import { formatDistanceToNow } from "date-fns";
import { HiOutlineDocumentText } from "react-icons/hi2";

import type { RemovedBoardTabsDtoOutput } from "@kan/api-client/hooks";
import { useGetBoard, useGetRemovedBoardTabs } from "@kan/api-client/hooks";

import Button from "~/components/Button";
import ConfirmDelete from "~/components/ConfirmDelete";
import Modal from "~/components/modal";
import { useLocalisation } from "~/hooks/useLocalisation";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { areaName } from "~/utils/forYou";
import { PAGES_URL } from "~/utils/pageUrl";
import {
  ArchiveEmpty,
  archiveHeaderClass,
  ArchivePage,
  archiveRowClass,
  ArchiveSkeletonRows,
} from "../components/ArchivePage";
import { useRemovedPages } from "./useRemovedPages";

type RemovedPage = RemovedBoardTabsDtoOutput["results"][number];

const DELETE_PAGE = "DELETE_REMOVED_PAGE";

/** Fork addition. Pages taken off a board, until someone deletes them. */
export default function RemovedPagesView({
  isTemplate = false,
  area,
}: {
  isTemplate?: boolean;
  /** Set for a workspace's Pages, which has no board to go back to. */
  area?: { boardPublicId: string; workspacePublicId: string };
}) {
  const params = useParams() as { boardId: string } | null;
  const boardPublicId = area?.boardPublicId ?? params?.boardId ?? "";
  const enabled = boardPublicId.length >= 12;

  const { modalContentType, entityId, isOpen, openModal } = useModal();
  const { canEditBoard, canDeleteBoard } = usePermissions();
  const { dateLocale } = useLocalisation();
  const { bringBack, deleteForGood } = useRemovedPages(
    boardPublicId,
    area?.workspacePublicId,
  );

  const { data: board } = useGetBoard(
    boardPublicId,
    { cardView: "summary", type: isTemplate ? "template" : "regular" },
    { query: { enabled: enabled && !area, select: (res) => res.data } },
  );
  const {
    data: pages = [],
    isLoading,
    isError,
  } = useGetRemovedBoardTabs(boardPublicId, {
    query: { enabled, select: (res) => res.data.results },
  });
  const toDelete = pages.find(({ publicId }) => publicId === entityId);

  const renderRow = (page: RemovedPage) => {
    const removedBy = page.removedBy;
    const when = formatDistanceToNow(new Date(page.removedAt), {
      addSuffix: true,
      locale: dateLocale,
    });
    const who = removedBy && t`by ${removedBy}`;
    return (
      <tr key={page.publicId} className={archiveRowClass}>
        <td className="w-full max-w-0 px-2 py-2.5">
          <p className="truncate text-sm font-medium text-neutral-900 dark:text-dark-1000">
            {page.name}
          </p>
          <p className="truncate text-xs text-light-900 dark:text-dark-900">
            {page.excerpt || t`Empty page`}
          </p>
          {page.subpageCount > 0 && (
            <p className="truncate text-xs text-light-900 dark:text-dark-900">
              {plural(page.subpageCount, {
                one: "With # page under it",
                other: "With # pages under it",
              })}
            </p>
          )}
          <p className="truncate text-xs text-light-900 sm:hidden dark:text-dark-900">
            {when} {who}
          </p>
        </td>
        <td className="hidden px-2 text-xs whitespace-nowrap text-light-950 sm:table-cell dark:text-dark-950">
          <p>{when}</p>
          {who && <p className="text-light-900 dark:text-dark-900">{who}</p>}
        </td>
        <td className="px-2">
          <div className="flex flex-col items-stretch justify-end gap-1 py-2 sm:flex-row sm:items-center">
            {(canEditBoard || board?.forYou?.isYou) && (
              <Button
                size="xs"
                variant="secondary"
                onClick={() => bringBack(page)}
              >
                {t`Bring back`}
              </Button>
            )}
            {canDeleteBoard && (
              <button
                type="button"
                onClick={() => openModal(DELETE_PAGE, page.publicId)}
                className="rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap text-red-600 hover:bg-light-300 dark:text-red-400 dark:hover:bg-dark-300"
              >
                {t`Delete forever`}
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  };

  return (
    <ArchivePage
      title={t`Removed pages`}
      boardName={
        area ? t`Pages` : board?.forYou ? areaName(board.forYou) : board?.name
      }
      boardHref={
        area
          ? PAGES_URL
          : `/${isTemplate ? "templates" : "boards"}/${boardPublicId}`
      }
    >
      {isError ? (
        <p className="text-sm text-light-900 dark:text-dark-900">
          {t`Unable to load removed pages.`}
        </p>
      ) : !isLoading && pages.length === 0 ? (
        <ArchiveEmpty
          icon={<HiOutlineDocumentText />}
          title={t`No removed pages`}
          hint={t`Pages you remove stay here until you bring them back or delete them.`}
        />
      ) : (
        <div className="-mx-2 pb-16">
          <table className="min-w-full">
            <thead className="border-b border-light-400 dark:border-dark-300">
              <tr>
                <th scope="col" className={archiveHeaderClass}>{t`Page`}</th>
                <th
                  scope="col"
                  className={`hidden sm:table-cell ${archiveHeaderClass}`}
                >{t`Removed`}</th>
                <th scope="col" className={archiveHeaderClass}>
                  <span className="sr-only">{t`Page options`}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-300 dark:divide-dark-200">
              {isLoading ? (
                <ArchiveSkeletonRows columns={3} />
              ) : (
                pages.map(renderRow)
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === DELETE_PAGE && !!toDelete}
      >
        {toDelete && (
          <ConfirmDelete
            question={t`Delete ${toDelete.name ?? ""} forever?`}
            detail={
              toDelete.subpageCount
                ? t`Its text, history and comments go with it, and so do the pages that were removed with it. This can't be undone.`
                : t`Its text, history and comments go with it. This can't be undone.`
            }
            onDelete={() => deleteForGood(toDelete)}
          />
        )}
      </Modal>
    </ArchivePage>
  );
}
