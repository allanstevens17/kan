import { t } from "@lingui/core/macro";

import ConfirmDelete from "~/components/ConfirmDelete";

/** Asks before a comment on a card or a page is deleted. */
export default function DeleteComment({ onDelete }: { onDelete: () => void }) {
  return (
    <ConfirmDelete
      question={t`Are you sure you want to delete this comment?`}
      onDelete={onDelete}
    />
  );
}
