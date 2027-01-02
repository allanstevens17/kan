import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";

import { getGetPageQueryKey, useDeleteAgentNote } from "@kan/api-client/hooks";

import ConfirmDelete from "~/components/ConfirmDelete";
import { usePopup } from "~/providers/popup";

/** Asks before a note for agents is deleted from a page. */
export default function DeleteAgentNote({
  pagePublicId,
  notePublicId,
  writtenBy,
}: {
  pagePublicId: string;
  notePublicId: string;
  writtenBy: string;
}) {
  const queryClient = useQueryClient();
  const { showPopup } = usePopup();
  const remove = useDeleteAgentNote({
    mutation: {
      onError: () =>
        showPopup({
          header: t`Unable to delete note`,
          message: t`Please try again.`,
          icon: "error",
        }),
      onSettled: () =>
        queryClient.invalidateQueries({
          queryKey: getGetPageQueryKey(pagePublicId),
        }),
    },
  });
  return (
    <ConfirmDelete
      question={t`Delete the note from ${writtenBy}?`}
      onDelete={() => remove.mutate({ pagePublicId, notePublicId })}
    />
  );
}
