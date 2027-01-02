import { t } from "@lingui/core/macro";
import { HiOutlinePaperClip, HiXMark } from "react-icons/hi2";

import { usePageAttachments } from "~/hooks/usePageAttachments";

const chipClass =
  "flex max-w-full items-center gap-1.5 rounded-md border border-light-400 bg-light-50 px-2 py-1 text-xs text-neutral-900 dark:border-dark-400 dark:bg-dark-100 dark:text-dark-1000";

/** Fork addition. The files that came with an answer, to open or download. */
export function AnswerFiles({
  files,
  pagePublicId,
}: {
  files: { publicId: string; name: string }[];
  pagePublicId: string;
}) {
  const { attachments } = usePageAttachments(pagePublicId);
  if (!files.length) return null;
  return (
    <ul aria-label={t`Attachments`} className="my-1.5 flex flex-wrap gap-1.5">
      {files.map(({ publicId, name }) => {
        const file = attachments.find((one) => one.publicId === publicId);
        const opens = /^image\/(?!svg)|^application\/pdf$/.test(
          file?.contentType ?? "",
        );
        const href = (opens && file?.url) || file?.downloadUrl;
        const label = (
          <>
            <HiOutlinePaperClip
              className="h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">{name}</span>
          </>
        );
        return (
          <li key={publicId} className="max-w-full min-w-0">
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                // Not as the links in the page's text.
                className={`${chipClass} font-normal! text-neutral-900! no-underline! hover:bg-light-200 dark:text-dark-1000! dark:hover:bg-dark-300`}
              >
                {label}
              </a>
            ) : (
              // Deleted since, or not read yet.
              <span className={`${chipClass} opacity-60`}>{label}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Those someone is about to send, which can still be left out. */
export function ChosenFiles({
  names,
  onRemove,
}: {
  names: string[];
  onRemove: (place: number) => void;
}) {
  if (!names.length) return null;
  return (
    <ul aria-label={t`Attachments`} className="mt-2 flex flex-wrap gap-1.5">
      {names.map((name, place) => (
        <li key={`${name}-${place}`} className={chipClass}>
          <HiOutlinePaperClip
            className="h-3.5 w-3.5 shrink-0"
            aria-hidden="true"
          />
          <span className="truncate">{name}</span>
          <button
            type="button"
            aria-label={t`Remove ${name}`}
            onClick={() => onRemove(place)}
            className="-mr-0.5 rounded p-0.5 hover:bg-light-300 dark:hover:bg-dark-400"
          >
            <HiXMark className="h-3.5 w-3.5" />
          </button>
        </li>
      ))}
    </ul>
  );
}
