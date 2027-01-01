import { t } from "@lingui/core/macro";
import { useQueryClient } from "@tanstack/react-query";
import { FaGithub } from "react-icons/fa";
import {
  HiEllipsisHorizontal,
  HiOutlinePencilSquare,
  HiOutlineTrash,
} from "react-icons/hi2";

import type { CardGitHubFilesDtoOutput } from "@kan/api-client/hooks";
import {
  getGetCardGitHubFilesQueryKey,
  getGetGitHubFileQueryKey,
  useAddGitHubFileToCard,
  useGetCardGitHubFiles,
  useRemoveGitHubFileFromCard,
} from "@kan/api-client/hooks";

import Dropdown from "~/components/Dropdown";
import {
  Collapsible,
  FileDetails,
  FileText,
  LinkSignIn,
  useGitHubFile,
} from "~/components/GitHubFile";
import { usePopup } from "~/providers/popup";

export const useCardGitHubFiles = (cardPublicId: string, enabled: boolean) =>
  useGetCardGitHubFiles(cardPublicId, {
    query: {
      enabled: enabled && cardPublicId.length >= 12,
      select: (res) => res.data.results,
    },
  }).data ?? [];

export function useAddFileToCard(cardPublicId: string) {
  const queryClient = useQueryClient();
  const add = useAddGitHubFileToCard();
  return async (url: string) => {
    const response = await add.mutateAsync({ cardPublicId, data: { url } });
    // Read already, to see whether it can be shown.
    queryClient.setQueryData(
      getGetGitHubFileQueryKey(response.data.publicId),
      response,
    );
    await queryClient.invalidateQueries({
      queryKey: getGetCardGitHubFilesQueryKey(cardPublicId),
    });
  };
}

function CardFile({
  place,
  onRemove,
}: {
  place: CardGitHubFilesDtoOutput["results"][number];
  onRemove?: () => void;
}) {
  const { data: file, error } = useGitHubFile(place.publicId);
  const fileName = place.path.split("/").pop();

  return (
    <article className="rounded-lg border border-light-300 dark:border-dark-300">
      <header className="flex items-start gap-2 border-b border-light-300 py-2 pr-2 pl-3 dark:border-dark-300">
        <FaGithub
          className="mt-1 h-3.5 w-3.5 shrink-0 text-light-900 dark:text-dark-900"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-light-1000 dark:text-dark-1000">
            {file?.title ?? fileName}
          </h3>
          <p className="truncate text-xs text-light-900 dark:text-dark-900">
            {place.repository}/{place.path}
          </p>
        </div>
        {(file ?? onRemove) && (
          <Dropdown
            ariaLabel={t`File options`}
            items={[
              file
                ? [
                    {
                      label: t`Open on GitHub`,
                      icon: <FaGithub />,
                      action: () => window.open(file.url, "_blank", "noopener"),
                    },
                    {
                      label: t`Edit on GitHub`,
                      icon: <HiOutlinePencilSquare />,
                      disabled: file.status !== "ok",
                      action: () =>
                        window.open(file.editUrl, "_blank", "noopener"),
                    },
                  ]
                : [],
              onRemove
                ? [
                    {
                      label: t`Remove from card`,
                      icon: <HiOutlineTrash />,
                      isDanger: true,
                      action: onRemove,
                    },
                  ]
                : [],
            ]}
          >
            <HiEllipsisHorizontal className="h-5 w-5 text-light-900 dark:text-dark-900" />
          </Dropdown>
        )}
      </header>
      <div className="px-3 py-3">
        {file ? (
          <>
            <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1 empty:hidden">
              <LinkSignIn file={file} />
              <FileDetails file={file} />
            </div>
            <Collapsible>
              <FileText file={file} />
            </Collapsible>
          </>
        ) : error ? (
          <p className="text-sm text-light-900 dark:text-dark-900">
            {t`Unable to load this file. Please try again.`}
          </p>
        ) : (
          <div className="h-4 w-2/3 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
        )}
      </div>
    </article>
  );
}

/** Fork addition. Files on GitHub, shown on a card. */
export default function GitHubFiles({
  files,
  cardPublicId,
  canEdit,
}: {
  files: CardGitHubFilesDtoOutput["results"];
  cardPublicId: string;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const { showPopup } = usePopup();
  const remove = useRemoveGitHubFileFromCard({
    mutation: {
      onError: () =>
        showPopup({
          header: t`Unable to remove the file`,
          message: t`Please try again.`,
          icon: "error",
        }),
      onSettled: () =>
        queryClient.invalidateQueries({
          queryKey: getGetCardGitHubFilesQueryKey(cardPublicId),
        }),
    },
  });

  return (
    <div className="flex flex-col gap-3">
      {files.map((file) => (
        <CardFile
          key={file.publicId}
          place={file}
          onRemove={
            canEdit
              ? () =>
                  remove.mutate({ cardPublicId, filePublicId: file.publicId })
              : undefined
          }
        />
      ))}
    </div>
  );
}
