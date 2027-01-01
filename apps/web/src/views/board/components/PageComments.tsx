import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import {
  getGetPageCommentsQueryKey,
  getGetPageQueryKey,
  useAddPageComment,
  useDeletePageComment,
  useGetPageComments,
  useUpdatePageComment,
} from "@kan/api-client/hooks";
import { authClient } from "@kan/auth/client";

import CommentForm from "~/components/Comments/CommentForm";
import CommentItem from "~/components/Comments/CommentItem";
import DeleteComment from "~/components/Comments/DeleteComment";
import Modal from "~/components/modal";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import {
  getMentionableMembers,
  useBoardAssignableMembers,
} from "~/views/card/components/memberOptions";

/** Fork addition. What people say about a page, oldest first. */
export default function PageComments({
  pagePublicId,
  board,
}: {
  pagePublicId: string;
  board: { publicId: string; workspace: { publicId: string } };
}) {
  const queryClient = useQueryClient();
  const { showPopup } = usePopup();
  const { isOpen, modalContentType, entityId, openModal } = useModal();
  const { canEditComment, canDeleteComment } = usePermissions();
  const { data: session } = authClient.useSession();
  const members = useBoardAssignableMembers(board) ?? [];
  const { data: comments, isError } = useGetPageComments(pagePublicId, {
    query: { select: (res) => res.data.results },
  });

  const onSettled = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: getGetPageCommentsQueryKey(pagePublicId),
      }),
      // It has how many there are.
      queryClient.invalidateQueries({
        queryKey: getGetPageQueryKey(pagePublicId),
      }),
    ]);
  const onError = (header: string) => () =>
    showPopup({
      header,
      message: t`Please try again later, or contact customer support.`,
      icon: "error",
    });
  const add = useAddPageComment({ mutation: { onSettled } });
  const update = useUpdatePageComment({
    mutation: { onSettled, onError: onError(t`Unable to update comment`) },
  });
  const remove = useDeletePageComment({
    mutation: { onSettled, onError: onError(t`Unable to delete comment`) },
  });

  const list = useRef<HTMLDivElement>(null);
  const count = comments?.length ?? 0;
  useEffect(() => {
    // The newest is at the end, above the box to answer in.
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [count]);

  return (
    <>
      <div
        ref={list}
        className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4"
      >
        {isError && (
          <p className="text-sm text-light-900 dark:text-dark-900">
            {t`Unable to load the comments. Please try again.`}
          </p>
        )}
        {comments?.length === 0 && (
          <p className="text-sm text-light-900 dark:text-dark-900">
            {t`No comments yet.`}
          </p>
        )}
        {comments?.map((comment) => {
          const isAuthor =
            !!comment.createdBy && comment.createdBy.id === session?.user.id;
          return (
            <CommentItem
              key={comment.publicId}
              userId={comment.createdBy?.id ?? null}
              name={comment.createdBy?.name ?? t`Someone`}
              email={comment.createdBy?.email ?? ""}
              image={comment.createdBy?.image ?? null}
              agent={comment.agent}
              createdAt={comment.createdAt}
              comment={comment.comment}
              isEdited={!!comment.updatedAt}
              members={members}
              onSave={
                isAuthor && canEditComment
                  ? (text) =>
                      update.mutateAsync({
                        pagePublicId,
                        commentPublicId: comment.publicId,
                        data: { comment: text },
                      })
                  : undefined
              }
              isSaving={update.isPending}
              onDelete={
                isAuthor || canDeleteComment
                  ? () => openModal("DELETE_PAGE_COMMENT", comment.publicId)
                  : undefined
              }
            />
          );
        })}
      </div>
      <CommentForm
        publicId={pagePublicId}
        workspaceMembers={getMentionableMembers(members)}
        onSend={(comment) =>
          add.mutateAsync({ pagePublicId, data: { comment } })
        }
      />
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "DELETE_PAGE_COMMENT"}
      >
        <DeleteComment
          onDelete={() =>
            remove.mutate({ pagePublicId, commentPublicId: entityId })
          }
        />
      </Modal>
    </>
  );
}
