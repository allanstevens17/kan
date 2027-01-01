import { useAddCardComment } from "@kan/api-client/hooks";

import type { WorkspaceMember } from "~/components/Editor";
import CommentForm from "~/components/Comments/CommentForm";
import { useCardCache } from "~/utils/cardCache";
import { invalidateCard } from "~/utils/cardInvalidation";

const NewCommentForm = ({
  cardPublicId,
  workspaceMembers,
  onCommentCreated,
}: {
  cardPublicId: string;
  workspaceMembers: WorkspaceMember[];
  onCommentCreated?: (commentPublicId: string) => void;
}) => {
  const cardCache = useCardCache();
  const addComment = useAddCardComment({
    mutation: {
      onSuccess: ({ data }) => onCommentCreated?.(data.publicId),
      onSettled: () => invalidateCard(cardCache, cardPublicId),
    },
  });

  return (
    <CommentForm
      publicId={cardPublicId}
      workspaceMembers={workspaceMembers}
      onSend={(comment) =>
        addComment.mutateAsync({ cardPublicId, data: { comment } })
      }
    />
  );
};

export default NewCommentForm;
