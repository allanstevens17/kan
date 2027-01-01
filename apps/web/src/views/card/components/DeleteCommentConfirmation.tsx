import { t } from "@lingui/core/macro";

import { useDeleteCardComment } from "@kan/api-client/hooks";

import DeleteComment from "~/components/Comments/DeleteComment";
import { usePopup } from "~/providers/popup";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";

interface DeleteCommentConfirmationProps {
  cardPublicId: string;
  commentPublicId: string;
}

export function DeleteCommentConfirmation({
  cardPublicId,
  commentPublicId,
}: DeleteCommentConfirmationProps) {
  const cardCache = useCardCache();
  const { showPopup } = usePopup();

  const deleteCommentMutation = useDeleteCardComment({
    mutation: {
      onError: () => {
        showPopup({
          header: t`Unable to delete comment`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
      onSettled: async () => {
        await invalidateCard(cardCache, cardPublicId);
      },
    },
  });

  return (
    <DeleteComment
      onDelete={() =>
        deleteCommentMutation.mutate({ cardPublicId, commentPublicId })
      }
    />
  );
}
