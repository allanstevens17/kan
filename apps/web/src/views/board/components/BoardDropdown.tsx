import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import {
  HiArrowRightOnRectangle,
  HiEllipsisHorizontal,
  HiLink,
  HiOutlineDocumentDuplicate,
  HiOutlineDocumentMinus,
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
  HiStar,
} from "react-icons/hi2";
import { IoArchiveOutline } from "react-icons/io5";

import { useUpdateBoard } from "@kan/api-client/hooks";

import type { MenuEntry } from "~/components/MenuEntries";
import Dropdown from "~/components/Dropdown";
import { useCopy } from "~/hooks/useCopy";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";

export default function BoardDropdown({
  isTemplate,
  isForYou = false,
  canEditPages,
  isLoading,
  isArchived,
  boardPublicId,
  isFavorite,
  boardName,
  workspaceSlug,
  boardSlug,
  visibility,
  onChangeBackground,
  onCreateList,
}: {
  isTemplate: boolean;
  /** Someone's own area. Most of what a board has doesn't apply to it. */
  isForYou?: boolean;
  canEditPages: boolean;
  isLoading: boolean;
  boardPublicId: string;
  isArchived?: boolean;
  isFavorite?: boolean;
  boardName?: string;
  workspaceSlug?: string;
  boardSlug?: string;
  visibility?: string;
  onChangeBackground: () => void;
  /** Not there without the right to. */
  onCreateList?: () => void;
}) {
  const router = useRouter();
  const { openModal } = useModal();
  const { showPopup } = usePopup();
  const copy = useCopy();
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

  const copyLink = (path: string, message: string) =>
    copy(`${window.location.origin}${path}`, {
      header: t`Link copied`,
      message,
    });

  const isPublic = visibility === "public";

  const copyBoardLink = {
    label: isForYou ? t`Copy link` : t`Copy board link`,
    action: () =>
      void copyLink(
        isTemplate ? `/templates/${boardPublicId}` : `/boards/${boardPublicId}`,
        isTemplate
          ? t`Template URL copied to clipboard`
          : isForYou
            ? t`It only opens for who can see this area.`
            : t`Board URL copied to clipboard`,
      ),
    icon: <HiOutlineLink />,
  };
  const changeBackground = canEditBoard
    ? [
        {
          label: t`Change background`,
          action: onChangeBackground,
          icon: <HiOutlinePhoto />,
        },
      ]
    : [];
  const removedPages = canEditPages
    ? [
        {
          label: t`Removed pages`,
          action: () =>
            router.push(
              `/${isTemplate ? "templates" : "boards"}/${boardPublicId}/removed-pages`,
            ),
          icon: <HiOutlineDocumentMinus />,
        },
      ]
    : [];

  const areaItems: MenuEntry[][] = [
    [copyBoardLink],
    [...changeBackground, ...removedPages],
  ];

  const items: MenuEntry[][] = [
    [
      ...(onCreateList
        ? [
            {
              label: t`New list`,
              action: onCreateList,
              icon: <HiOutlinePlusSmall />,
            },
          ]
        : []),
      {
        label: isFavorite ? t`Remove from favorites` : t`Add to favorites`,
        action: handleToggleFavorite,
        icon: isFavorite ? <HiStar /> : <HiOutlineStar />,
      },
    ],
    [
      copyBoardLink,
      ...(!isTemplate && isPublic && workspaceSlug && boardSlug
        ? [
            {
              label: t`Copy public link`,
              action: () =>
                void copyLink(
                  `/${workspaceSlug}/${boardSlug}`,
                  t`Public board URL copied to clipboard`,
                ),
              icon: <HiOutlineLink />,
            },
          ]
        : []),
      ...(!isTemplate
        ? [
            {
              label: t`Board members`,
              action: () => router.push(`/boards/${boardPublicId}/members`),
              icon: <HiOutlineUserGroup />,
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
              icon: isPublic ? <HiOutlineEyeSlash /> : <HiOutlineEye />,
            },
            {
              label: t`Edit board URL`,
              action: () => openModal("UPDATE_BOARD_SLUG"),
              icon: <HiLink />,
            },
          ]
        : []),
    ],
    [
      ...changeBackground,
      ...(!isTemplate && canEditBoard
        ? [
            {
              label: t`Labels`,
              action: () => openModal("BOARD_LABELS"),
              icon: <HiOutlineTag />,
            },
          ]
        : []),
      ...(!isTemplate
        ? [
            {
              label: t`Archived cards`,
              action: () => router.push(`/boards/${boardPublicId}/archived`),
              icon: <HiOutlineInboxStack />,
            },
          ]
        : []),
      ...removedPages,
    ],
    [
      ...(!isTemplate && canCreateBoard
        ? [
            {
              label: t`Make template`,
              action: () => openModal("CREATE_TEMPLATE"),
              icon: <HiOutlineDocumentDuplicate />,
            },
          ]
        : []),
      ...(!isTemplate && canEditBoard
        ? [
            {
              label: t`Move to workspace`,
              action: () => openModal("MOVE_BOARD"),
              icon: <HiArrowRightOnRectangle />,
            },
          ]
        : []),
    ],
    [
      ...(!isTemplate && canArchiveBoard
        ? [
            {
              label: isArchived ? t`Unarchive board` : t`Archive board`,
              action: handleArchiveOrUnarchive,
              icon: <IoArchiveOutline />,
            },
          ]
        : []),
      ...(canDeleteBoard
        ? [
            {
              label: isTemplate ? t`Delete template` : t`Delete board`,
              action: () => openModal("DELETE_BOARD"),
              icon: <HiOutlineTrash />,
              isDanger: true,
            },
          ]
        : []),
    ],
  ];

  return (
    <Dropdown
      disabled={isLoading || isArchiveActionPending}
      items={isForYou ? areaItems : items}
      ariaLabel={t`Board options`}
      menuGap="md"
      buttonClassName="-mr-2"
    >
      <HiEllipsisHorizontal className="h-5 w-5 text-dark-900" />
    </Dropdown>
  );
}
