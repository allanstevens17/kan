import { t } from "@lingui/core/macro";
import { FaGithub } from "react-icons/fa";
import {
  HiEllipsisHorizontal,
  HiHashtag,
  HiOutlineCheckCircle,
  HiOutlineDocumentDuplicate,
  HiOutlineInboxStack,
  HiOutlinePhoto,
  HiOutlineTrash,
} from "react-icons/hi2";

import { useDuplicateCard } from "@kan/api-client/hooks";
import { authClient } from "@kan/auth/client";

import Dropdown from "~/components/Dropdown";
import { useCardArchive } from "~/hooks/useCardArchive";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useBoardCache } from "~/utils/boardCache";

export function useCopyCardLink(path: string) {
  const { showPopup } = usePopup();
  return async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      showPopup({
        header: t`Link copied`,
        icon: "success",
        message: t`Card URL copied to clipboard`,
      });
    } catch {
      showPopup({
        header: t`Unable to copy link`,
        icon: "error",
        message: t`Please try again.`,
      });
    }
  };
}

export default function CardDropdown({
  cardPublicId,
  isTemplate,
  cardCreatedBy,
  ticketNumber,
  listPublicId,
  isArchived,
  hasCover,
  onAddCover,
  onRemoveCover,
  onAddGitHubFile,
}: {
  cardPublicId: string;
  isTemplate?: boolean;
  cardCreatedBy?: string | null;
  ticketNumber?: string | null;
  listPublicId?: string;
  isArchived?: boolean;
  hasCover?: boolean;
  onAddCover?: () => void;
  onRemoveCover?: () => void;
  onAddGitHubFile?: () => void;
}) {
  const { openModal } = useModal();
  const { showPopup } = usePopup();
  const { canEditCard, canDeleteCard } = usePermissions();
  const { data: session } = authClient.useSession();
  const boardCache = useBoardCache();
  const { archive, unarchive } = useCardArchive();
  const isCreator = cardCreatedBy && session?.user.id === cardCreatedBy;

  const duplicateCard = useDuplicateCard({
    mutation: {
      onSuccess: () => {
        showPopup({
          header: t`Card duplicated`,
          icon: "success",
          message: t`Card duplicated successfully.`,
        });
      },
      onError: () => {
        showPopup({
          header: t`Unable to duplicate card`,
          icon: "error",
          message: t`Please try again.`,
        });
      },
      onSettled: async () => {
        await boardCache.invalidate();
      },
    },
  });

  const handleCopyTicketId = async () => {
    if (!ticketNumber) return;
    try {
      await navigator.clipboard.writeText(ticketNumber);
      showPopup({
        header: t`ID copied`,
        icon: "success",
        message: t`Ticket ID copied to clipboard`,
      });
    } catch (error) {
      console.error(error);
      showPopup({
        header: t`Unable to copy ID`,
        icon: "error",
        message: t`Please try again.`,
      });
    }
  };

  const items = [
    ...(ticketNumber
      ? [
          {
            label: t`Copy ticket ID`,
            action: handleCopyTicketId,
            icon: <HiHashtag className="h-[16px] w-[16px] text-dark-900" />,
          },
        ]
      : []),
    ...(canEditCard
      ? [
          {
            label: t`Add checklist`,
            action: () => openModal("ADD_CHECKLIST"),
            icon: (
              <HiOutlineCheckCircle className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(onAddGitHubFile
      ? [
          {
            label: t`Show a file from GitHub`,
            action: onAddGitHubFile,
            icon: <FaGithub className="h-[16px] w-[16px] text-dark-900" />,
          },
        ]
      : []),
    ...(onAddCover
      ? [
          {
            label: hasCover ? t`Change cover image` : t`Add cover image`,
            action: onAddCover,
            icon: (
              <HiOutlinePhoto className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(hasCover && onRemoveCover
      ? [
          {
            label: t`Remove cover image`,
            action: onRemoveCover,
            icon: (
              <HiOutlinePhoto className="h-[16px] w-[16px] text-dark-900" />
            ),
          },
        ]
      : []),
    ...(canEditCard && !isArchived
      ? [
          {
            label: t`Duplicate card`,
            action: () => {
              if (!listPublicId) return;
              duplicateCard.mutate({
                cardPublicId,
                data: {
                  listPublicId,
                  afterCardPublicId: cardPublicId,
                  copyLabels: true,
                  copyMembers: true,
                  copyChecklists: true,
                },
              });
            },
            icon: (
              <HiOutlineDocumentDuplicate className="h-[16px] w-[16px] text-dark-900" />
            ),
            disabled: duplicateCard.isPending || !listPublicId,
          },
        ]
      : []),
    ...(!isTemplate && (canEditCard || isCreator)
      ? [
          {
            label: isArchived ? t`Unarchive card` : t`Archive card`,
            action: () =>
              (isArchived ? unarchive : archive).mutate({ cardPublicId }),
            icon: (
              <HiOutlineInboxStack className="h-[16px] w-[16px] text-dark-900" />
            ),
            disabled: archive.isPending || unarchive.isPending,
          },
        ]
      : []),
    ...(canDeleteCard || isCreator
      ? [
          {
            label: t`Delete card`,
            isDanger: true,
            action: () => openModal("DELETE_CARD", cardPublicId),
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
    <Dropdown items={items} ariaLabel={t`Card options`}>
      <HiEllipsisHorizontal className="h-5 w-5 text-dark-900" />
    </Dropdown>
  );
}
