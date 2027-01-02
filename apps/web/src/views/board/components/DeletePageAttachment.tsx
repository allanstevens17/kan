import { t } from "@lingui/core/macro";

import { useDeletePageAttachment } from "@kan/api-client/hooks";

import ConfirmDelete from "~/components/ConfirmDelete";
import { usePageAttachments } from "~/hooks/usePageAttachments";
import { usePopup } from "~/providers/popup";

/** Asks before a file is deleted from a page, as it can't come back. */
export default function DeletePageAttachment({
  pagePublicId,
  attachmentPublicId,
  name,
}: {
  pagePublicId: string;
  attachmentPublicId: string;
  name: string;
}) {
  const { showPopup } = usePopup();
  const { reload } = usePageAttachments(pagePublicId);
  const remove = useDeletePageAttachment({
    mutation: {
      onError: () =>
        showPopup({
          header: t`Unable to delete attachment`,
          message: t`Please try again.`,
          icon: "error",
        }),
      onSettled: reload,
    },
  });
  return (
    <ConfirmDelete
      question={t`Delete ${name} for good?`}
      onDelete={() => remove.mutate({ attachmentPublicId })}
    />
  );
}
