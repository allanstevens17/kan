import { Dialog, DialogBackdrop, DialogPanel } from "@headlessui/react";
import { t } from "@lingui/core/macro";
import { HiExclamationTriangle } from "react-icons/hi2";

import Button from "~/components/Button";

/** Fork addition: asked before something risky is switched on. */
export default function WarningDialog({
  question,
  warning,
  note,
  onCancel,
  onAllow,
}: {
  question: string;
  warning: string;
  note?: string;
  onCancel: () => void;
  onAllow: () => void;
}) {
  return (
    <Dialog
      open
      role="alertdialog"
      aria-label={question}
      onClose={onCancel}
      className="relative z-50"
    >
      <DialogBackdrop className="fixed inset-0 bg-black/40 dark:bg-black/60" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel className="w-full max-w-[400px] rounded-xl bg-white p-5 shadow-3xl-light ring-1 ring-black/5 dark:bg-dark-100 dark:shadow-3xl-dark dark:ring-white/10">
          <div className="flex gap-3">
            <HiExclamationTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-2">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-dark-1000">
                {question}
              </h2>
              <p className="text-sm text-pretty text-light-900 dark:text-dark-900">
                {warning}
              </p>
              {note && (
                <p className="text-sm font-medium text-pretty text-neutral-900 dark:text-dark-1000">
                  {note}
                </p>
              )}
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button size="sm" type="button" onClick={onCancel}>
              {t`Keep it off`}
            </Button>
            <Button
              size="sm"
              type="button"
              variant="secondary"
              onClick={onAllow}
            >
              {t`I understand, allow it`}
            </Button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
}
