import { t } from "@lingui/core/macro";

import Button from "~/components/Button";
import { useModal } from "~/providers/modal";

/** Asks before something is taken away. */
export default function ConfirmDelete({
  question,
  detail = t`This action can't be undone.`,
  confirmLabel = t`Delete`,
  onDelete,
}: {
  question: string;
  detail?: string;
  confirmLabel?: string;
  onDelete: () => void;
}) {
  const { closeModal } = useModal();

  return (
    <div className="p-5">
      <div className="flex w-full flex-col justify-between">
        <h2 className="pb-2 text-sm font-semibold text-neutral-900 dark:text-dark-1000">
          {question}
        </h2>
        <p className="text-sm text-light-900 dark:text-dark-900">{detail}</p>
      </div>
      <div className="mt-5 flex justify-end">
        <button
          className="mr-4 inline-flex justify-center rounded-md border border-light-600 bg-light-50 px-3 py-2 text-sm font-semibold text-neutral-900 shadow-xs focus-visible:outline-hidden dark:border-dark-600 dark:bg-dark-300 dark:text-dark-1000"
          onClick={() => closeModal()}
        >
          {t`Cancel`}
        </button>
        <Button
          size="sm"
          onClick={() => {
            closeModal();
            onDelete();
          }}
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}
