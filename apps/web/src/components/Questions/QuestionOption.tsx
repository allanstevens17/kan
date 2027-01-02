import { t } from "@lingui/core/macro";
import { HiOutlineArrowsPointingOut } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { QuestionOption } from "./questionText";

/** Fork addition: what every answer to choose from is drawn in. */
export const optionBoxClass =
  "flex items-start gap-3 rounded-lg border border-light-600 px-3 py-2.5 text-[0.875rem] leading-6 dark:border-dark-600";

/** Answers with a picture stand next to each other, to compare them. */
export const optionsClass = (options: QuestionOption[]) =>
  options.some(({ imageUrl }) => imageUrl)
    ? "grid grid-cols-1 gap-3 @[30rem]/question:grid-cols-2"
    : "space-y-2";

/** Its picture, over the whole width of the answer. */
export const OptionPicture = ({
  option: { label, imageUrl },
}: {
  option: QuestionOption;
}) =>
  imageUrl && (
    <span className="relative block w-full overflow-hidden rounded-md bg-light-300 dark:bg-dark-300">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageUrl}
        alt={label}
        className="mx-auto block max-h-96 max-w-full"
      />
      <a
        href={imageUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t`Open the picture on its own`}
        title={t`Open the picture on its own`}
        className="absolute top-2 right-2 rounded-md bg-black/60 p-1.5 text-white! outline-hidden hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-white"
      >
        <HiOutlineArrowsPointingOut className="h-4 w-4" aria-hidden="true" />
      </a>
    </span>
  );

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
  option: { label, note, isSuggested },
  isChosen,
}: {
  option: QuestionOption;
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
  </span>
);
