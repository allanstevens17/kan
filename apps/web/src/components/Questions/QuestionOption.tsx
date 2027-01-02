import { t } from "@lingui/core/macro";
import { twMerge } from "tailwind-merge";

import type { Question } from "./questionText";

/** Fork addition: what every answer to choose from is drawn in. */
export const optionBoxClass =
  "flex items-start gap-3 rounded-lg border border-light-600 px-3 py-2.5 text-[0.875rem] leading-6 dark:border-dark-600";

export const OptionLetter = ({
  place,
  isChosen,
}: {
  place: number;
  isChosen?: boolean;
}) => (
  <span
    aria-hidden="true"
    className={twMerge(
      "flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-light-400 text-xs font-semibold text-light-950 dark:bg-dark-400 dark:text-dark-950",
      isChosen &&
        "bg-indigo-600 text-white dark:bg-indigo-400 dark:text-dark-50",
    )}
  >
    {String.fromCharCode(65 + place)}
  </span>
);

export const OptionText = ({
  option: { label, note, image, isSuggested },
  isChosen,
}: {
  option: Question["options"][number];
  isChosen?: boolean;
}) => (
  <span className="min-w-0 flex-1 break-words">
    <span className="font-medium">{label}</span>
    {isSuggested && (
      <span
        className={twMerge(
          "ml-2 inline-block rounded-[5px] bg-indigo-100 px-1.5 py-1 align-[1px] text-[0.71875rem] leading-none font-semibold whitespace-nowrap text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300",
          isChosen &&
            "bg-indigo-600 text-white dark:bg-indigo-400 dark:text-dark-50",
        )}
      >
        {t`Recommended`}
      </span>
    )}
    {note && (
      <span className="block text-[0.78125rem] leading-5 text-light-900 dark:text-dark-900">
        {note}
      </span>
    )}
    {image && (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={image}
        alt={label}
        className="mt-2 max-h-72 max-w-full rounded-md"
      />
    )}
  </span>
);
