import { t } from "@lingui/core/macro";
import { format } from "date-fns";
import { useState } from "react";
import { HiChevronDown } from "react-icons/hi2";

import Button from "~/components/Button";
import Dropdown from "~/components/Dropdown";
import { useLocalisation } from "~/hooks/useLocalisation";

const MAX_LENGTH = 20_000;

interface Guide {
  content: string;
  canEdit: boolean;
  versions: { content: string; savedAt: string; savedBy: string | null }[];
}

/** Fork addition. One guide agents read: edit, save, or go back to a version. */
export default function AgentGuideEditor({
  label,
  placeholder,
  guide,
  isSaving,
  onSave,
}: {
  label: string;
  placeholder: string;
  guide?: Guide;
  isSaving: boolean;
  onSave: (content: string) => Promise<unknown>;
}) {
  const { dateLocale } = useLocalisation();
  // Null until something is typed, so a refetch never overwrites a draft.
  const [draft, setDraft] = useState<string | null>(null);

  const saved = guide?.content ?? "";
  const text = draft ?? saved;
  const isChanged = draft !== null && draft.trim() !== saved;
  const earlier = guide?.versions.slice(1) ?? [];

  if (guide && !guide.canEdit)
    return (
      <div className="max-h-[420px] overflow-y-auto rounded-md px-3 py-2 text-sm whitespace-pre-wrap text-neutral-900 ring-1 ring-light-300 ring-inset dark:text-dark-1000 dark:ring-dark-300">
        {saved || (
          <span className="text-light-900 dark:text-dark-900">
            {t`Nothing written yet. This workspace's admins can add it.`}
          </span>
        )}
      </div>
    );

  return (
    <div>
      <textarea
        aria-label={label}
        value={text}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={placeholder}
        disabled={!guide}
        maxLength={MAX_LENGTH}
        rows={Math.min(18, Math.max(6, text.split("\n").length + 1))}
        className="block w-full resize-y rounded-md border-0 bg-transparent px-3 py-2 text-sm leading-6 text-neutral-900 ring-1 ring-light-600 ring-inset placeholder:text-dark-800 focus:ring-2 focus:ring-light-700 focus:outline-hidden focus:ring-inset dark:text-dark-1000 dark:ring-dark-600 dark:focus:ring-dark-700"
      />
      <div className="mt-2 flex min-h-8 items-center justify-between gap-2">
        {earlier.length > 0 ? (
          <Dropdown
            ariaLabel={t`Earlier versions`}
            align="start"
            buttonClassName="-ml-2 w-auto gap-1 px-2 text-xs text-light-900 dark:text-dark-900"
            items={earlier.map((version) => {
              const when = format(new Date(version.savedAt), "PP p", {
                locale: dateLocale,
              });
              return {
                label: version.savedBy ? `${when}, ${version.savedBy}` : when,
                action: () => setDraft(version.content),
              };
            })}
          >
            {t`Earlier versions`}
            <HiChevronDown className="h-3 w-3" />
          </Dropdown>
        ) : (
          <span />
        )}
        {isChanged && (
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              {t`Cancel`}
            </Button>
            <Button
              size="sm"
              isLoading={isSaving}
              onClick={() =>
                void onSave(text).then(
                  () => setDraft(null),
                  () => undefined,
                )
              }
            >
              {t`Save`}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
