import { t } from "@lingui/core/macro";

import { useGetCard, useUpdateCardComment } from "@kan/api-client/hooks";

import type { CardActivities } from "~/utils/cardCache";
import CommentItem from "~/components/Comments/CommentItem";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";
import { useBoardAssignableMembers } from "./memberOptions";

export const commentElementId = (publicId: string) => `comment-${publicId}`;

const Comment = ({
  publicId,
  cardPublicId,
  userId,
  name,
  email,
  image,
  agent,
  isLoading,
  createdAt,
  comment,
  isAuthor,
  isEdited = false,
  isViewOnly = false,
}: {
  publicId: string | undefined;
  cardPublicId: string;
  userId: string | null;
  name: string;
  email: string;
  image: string | null;
  agent?: CardActivities["results"][number]["agent"];
  isLoading: boolean;
  createdAt: string;
  comment: string | undefined;
  isAuthor: boolean;
  isEdited: boolean;
  isViewOnly: boolean;
}) => {
  const cardCache = useCardCache();
  const { showPopup } = usePopup();
  const { openModal } = useModal();
  const { canEditComment, canDeleteComment } = usePermissions();

  const { data: cardData } = useGetCard(cardPublicId, {
    query: {
      enabled: !!cardPublicId && cardPublicId.length >= 12,
      select: (res) => res.data,
    },
  });

  const members = useBoardAssignableMembers(cardData?.list.board) ?? [];

  const updateCommentMutation = useUpdateCardComment({
    mutation: {
      onSuccess: () => invalidateCard(cardCache, cardPublicId),
      onError: () => {
        showPopup({
          header: t`Unable to update comment`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
    },
  });

  if (!publicId) return null;

  return (
    <CommentItem
      id={commentElementId(publicId)}
      userId={userId}
      name={name}
      email={email}
      image={image}
      agent={agent}
      isLoading={isLoading}
      createdAt={createdAt}
      comment={comment}
      isEdited={isEdited}
      members={members}
      onSave={
        isAuthor && canEditComment && !isViewOnly
          ? (comment) =>
              updateCommentMutation.mutateAsync({
                cardPublicId,
                commentPublicId: publicId,
                data: { comment },
              })
          : undefined
      }
      isSaving={updateCommentMutation.isPending}
      onDelete={
        (isAuthor || canDeleteComment) && !isViewOnly
          ? () => openModal("DELETE_COMMENT", publicId)
          : undefined
      }
    />
  );
};

export default Comment;
