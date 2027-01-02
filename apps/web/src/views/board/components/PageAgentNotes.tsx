import { t } from "@lingui/core/macro";
import { formatDistanceToNow } from "date-fns";
import { useId, useState } from "react";
import { HiChevronRight, HiOutlineTrash } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import type { Page } from "~/hooks/usePageSaver";
import PageEditor from "~/components/PageEditor";
import { useLocalisation } from "~/hooks/useLocalisation";
import { actorName } from "~/utils/agents";

type AgentNote = Page["agentNotes"][number];

const writtenBy = ({ savedBy }: AgentNote) =>
  savedBy ? actorName(savedBy.name ?? t`Someone`, savedBy.agent) : t`Someone`;

/**
 * Fork addition. What agents left on a page for each other, folded to one line
 * because people rarely need it.
 */
export default function PageAgentNotes({
  notes,
  onDelete,
}: {
  notes: AgentNote[];
  /** Not there without the right to. */
  onDelete?: (note: { publicId: string; writtenBy: string }) => void;
}) {
  const { dateLocale } = useLocalisation();
  const [isOpen, setIsOpen] = useState(false);
  const listId = useId();
  if (!notes.length) return null;
  const count = notes.length;

  return (
    <section aria-label={t`Notes for agents`} className="-mt-3 mb-5">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={() => setIsOpen(!isOpen)}
        className="-ml-1 flex items-center gap-1 rounded-[5px] py-1 pr-2 pl-0.5 text-xs text-light-900 outline-hidden hover:text-light-1000 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-900 dark:hover:text-dark-1000 dark:focus-visible:ring-dark-700"
      >
        <HiChevronRight
          aria-hidden="true"
          className={twMerge(
            "h-3.5 w-3.5 transition-transform motion-reduce:transition-none",
            isOpen && "rotate-90",
          )}
        />
        {t`Notes for agents, ${count}`}
      </button>
      <div
        id={listId}
        hidden={!isOpen}
        className="mt-1 rounded-md border border-light-300 bg-light-100 px-4 py-3 dark:border-dark-300 dark:bg-dark-200"
      >
        {isOpen && (
          <>
            <p className="text-xs text-light-900 dark:text-dark-900">
              {t`Agents leave these for each other. They aren't part of the page's text.`}
            </p>
            <ul className="divide-y divide-light-300 dark:divide-dark-400">
              {notes.map((note) => {
                const name = writtenBy(note);
                return (
                  <li key={note.publicId} className="py-3 last:pb-0">
                    <div className="mb-1 flex min-h-7 items-center justify-between gap-2">
                      <p className="min-w-0 text-xs break-words text-light-900 dark:text-dark-900">
                        <span className="font-semibold text-neutral-900 dark:text-dark-1000">
                          {name}
                        </span>
                        {" · "}
                        {formatDistanceToNow(new Date(note.savedAt), {
                          addSuffix: true,
                          locale: dateLocale,
                        })}
                      </p>
                      {onDelete && (
                        <button
                          type="button"
                          aria-label={t`Delete the note from ${name}`}
                          title={t`Delete note`}
                          onClick={() =>
                            onDelete({
                              publicId: note.publicId,
                              writtenBy: name,
                            })
                          }
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-light-900 outline-hidden hover:bg-light-300 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-900 dark:hover:bg-dark-400 dark:focus-visible:ring-dark-700"
                        >
                          <HiOutlineTrash className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <PageEditor
                      content={note.content}
                      label={t`Note from ${name}`}
                      isCompact
                    />
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
