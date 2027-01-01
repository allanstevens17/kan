import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import {
  HiArrowRightOnRectangle,
  HiCalendarDays,
  HiEllipsisHorizontal,
  HiLink,
  HiOutlineDocumentDuplicate,
  HiOutlineEye,
  HiOutlineEyeSlash,
  HiOutlineInboxStack,
  HiOutlineLink,
  HiOutlinePhoto,
  HiOutlinePlusSmall,
  HiOutlineStar,
  HiOutlineTag,
  HiOutlineTrash,
  HiOutlineUserGroup,
  HiOutlineViewColumns,
  HiStar,
} from "react-icons/hi2";
import { IoArchiveOutline } from "react-icons/io5";

import { useUpdateBoard } from "@kan/api-client/hooks";

import type { BoardView } from "./ViewToggle";
import Dropdown from "~/components/Dropdown";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";

export default function BoardDropdown({
  isTemplate,
  isLoading,
  isArchived,
  boardPublicId,
  isFavorite,
  boardName,
  workspaceSlug,
  boardSlug,
  visibility,
  view,
  onViewChange,
  onChangeBackground,
  onCreateList,
}: {
  isTemplate: boolean;
  isLoading: boolean;
  boardPublicId: string;
  isArchived?: boolean;
  isFavorite?: boolean;
  boardName?: string;
  workspaceSlug?: string;
  boardSlug?: string;
  visibility?: string;
  view: BoardView;
  onViewChange: (view: BoardView) => void;
  onChangeBackground: () => void;
  /** Not there without the right to. */
  onCreateList?: () => void;
}) {
  const router = useRouter();
  const { openModal } = useModal();
  const { showPopup } = usePopup();
  const { canEditBoard, canDeleteBoard, canCreateBoard, canArchiveBoard } =
    usePermissions();
  const boardCache = useBoardCache();

  const updateBoard = useUpdateBoard({
    mutation: {
      onSuccess: (_data, { data: variables }) => {
        void boardCache.invalidateLists();
        void boardCache.invalidate();
        if (variables.isArchived !== undefined) {
          showPopup({
            header: variables.isArchived
              ? t`Board archived`
              : t`Board unarchived`,
            message: variables.isArchived
              ? t`The board has been archived.`
              : t`The board has been unarchived.`,
            icon: "success",
          });
          void router.push(`/boards`);
        } else if (variables.favorite !== undefined) {
          showPopup({
            header: variables.favorite
              ? t`Added to favorites`
              : t`Removed from favorites`,
            message: variables.favorite
              ? t`${boardName ?? "Board"} has been added to your favorites.`
              : t`${boardName ?? "Board"} has been removed from your favorites.`,
            icon: "success",
          });
        } else if (variables.visibility !== undefined) {
          showPopup({
            header: t`Board visibility updated`,
            message: t`The visibility of your board has been set to ${variables.visibility}.`,
            icon: "success",
          });
        }
      },
      onError: () => {
        showPopup({
          header: t`Unable to update board`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
    },
  });

  const handleToggleFavorite = () => {
    updateBoard.mutate({ boardPublicId, data: { favorite: !isFavorite } });
  };

  const handleArchiveOrUnarchive = () => {
    updateBoard.mutate({ boardPublicId, data: { isArchived: !isArchived } });
  };

  const isArchiveActionPending = updateBoard.isPending;

  const copyLink = async (path: string, message: string) => {
    const url = `${window.location.origin}${path}`;
    try {
      await navigator.clipboard.writeText(url);
      showPopup({ header: t`Link copied`, icon: "success", message });
    } catch (error) {
      console.error(error);
      showPopup({
        header: t`Unable to copy link`,
        message: t`Please try again.`,
        icon: "error",
      });
    }
  };

  const handleCopyBoardLink = () =>
    copyLink(
      isTemplate ? `/templates/${boardPublicId}` : `/boards/${boardPublicId}`,
      isTemplate
        ? t`Template URL copied to clipboard`
        : t`Board URL copied to clipboard`,
    );

  const handleCopyPublicLink = () =>
    copyLink(
      `/${workspaceSlug}/${boardSlug}`,
      t`Public board URL copied to clipboard`,
    );

  const isPublic = visibility === "public";

  const items = [
    ...(onCreateList
      ? [
          {
            label: t`New list`,
            action: onCreateList,
            icon: (
              <HiOutlinePlusSmall className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    // Phones have no room for this one in the board header
    ...(!isTemplate
      ? [
          {
            label: view === "calendar" ? t`Lists` : t`Calendar`,
            action: () =>
              onViewChange(view === "calendar" ? "board" : "calendar"),
            icon:
              view === "calendar" ? (
                <HiOutlineViewColumns className="h-[16px] w-[16px] text-dark-900" />
              ) : (
                <HiCalendarDays className="h-[16px] w-[16px] text-dark-900" />
              ),
            className: "md:hidden",
          },
        ]
      : []),
    {
      label: t`Copy board link`,
      action: handleCopyBoardLink,
      icon: <HiOutlineLink className="h-[16px] w-[16px] text-dark-900" />,
    },
    ...(!isTemplate && visibility === "public" && workspaceSlug && boardSlug
      ? [
          {
            label: t`Copy public link`,
            action: handleCopyPublicLink,
            icon: <HiOutlineLink className="h-[16px] w-[16px] text-dark-900" />,
          },
        ]
      : []),
    ...(!isTemplate
      ? [
          {
            label: t`Board members`,
            action: () => router.push(`/boards/${boardPublicId}/members`),
            icon: (
              <HiOutlineUserGroup className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(!isTemplate
      ? [
          {
            label: t`Archived cards`,
            action: () => router.push(`/boards/${boardPublicId}/archived`),
            icon: (
              <HiOutlineInboxStack className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(!isTemplate && canCreateBoard
      ? [
          {
            label: t`Make template`,
            action: () => openModal("CREATE_TEMPLATE"),
            icon: (
              <HiOutlineDocumentDuplicate className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(canEditBoard
      ? [
          {
            label: t`Change background`,
            action: onChangeBackground,
            icon: (
              <HiOutlinePhoto className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(!isTemplate && canEditBoard
      ? [
          {
            label: t`Labels`,
            action: () => openModal("BOARD_LABELS"),
            icon: <HiOutlineTag className="h-[16px] w-[16px] text-dark-900" />,
          },
          {
            label: t`Edit board URL`,
            action: () => openModal("UPDATE_BOARD_SLUG"),
            icon: <HiLink className="h-[16px] w-[16px] text-dark-900" />,
          },
        ]
      : []),
    ...(!isTemplate && canEditBoard
      ? [
          {
            label: isPublic ? t`Make private` : t`Make public`,
            action: () =>
              updateBoard.mutate({
                boardPublicId,
                data: { visibility: isPublic ? "private" : "public" },
              }),
            icon: isPublic ? (
              <HiOutlineEyeSlash className="h-[16px] w-[16px] text-dark-900" />
            ) : (
              <HiOutlineEye className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(!isTemplate && canArchiveBoard
      ? [
          {
            label: isArchived ? t`Unarchive board` : t`Archive board`,
            action: handleArchiveOrUnarchive,
            icon: (
              <IoArchiveOutline className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(!isTemplate && canEditBoard
      ? [
          {
            label: t`Move to workspace`,
            action: () => openModal("MOVE_BOARD"),
            icon: (
              <HiArrowRightOnRectangle className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    {
      label: isFavorite ? t`Remove from favorites` : t`Add to favorites`,
      action: handleToggleFavorite,
      icon: isFavorite ? (
        <HiStar className="h-[16px] w-[16px] text-dark-900" />
      ) : (
        <HiOutlineStar className="h-[16px] w-[16px] text-dark-900" />
      ),
    },
    ...(canDeleteBoard
      ? [
          {
            label: isTemplate ? t`Delete template` : t`Delete board`,
            action: () => openModal("DELETE_BOARD"),
            icon: (
              <HiOutlineTrash className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
  ];

  if (items.length === 0) {
    return null;
  }

  return (
    <Dropdown
      disabled={isLoading || isArchiveActionPending}
      items={items}
      ariaLabel={t`Board options`}
      menuGap="md"
      buttonClassName="-mr-2"
    >
      <HiEllipsisHorizontal className="h-5 w-5 text-dark-900" />
    </Dropdown>
  );
}
