import Link from "next/link";
import { t } from "@lingui/core/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { useState } from "react";
import { FaGithub } from "react-icons/fa";
import { HiChevronDown, HiXMark } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { useGetGitHubAccounts, useGetGitHubFiles } from "@kan/api-client/hooks";

import { gitHubErrorMessage, gitHubMessage } from "~/components/GitHubFile";
import Input from "~/components/Input";
import SelectMenu from "~/components/SelectMenu";
import { useDebounce } from "~/hooks/useDebounce";
import { useModal } from "~/providers/modal";

const LAST_REPOSITORY = "kan_github-repository";

const lastRepository = (workspacePublicId: string) => {
  try {
    return localStorage.getItem(`${LAST_REPOSITORY}:${workspacePublicId}`);
  } catch {
    return null;
  }
};

const textClass = "px-5 py-6 text-sm text-light-900 dark:text-dark-900";

function FileRow({
  name,
  folder,
  disabled,
  onClick,
}: {
  name: string;
  folder?: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-baseline gap-2 rounded-md px-3 py-2 text-left text-[13px] text-neutral-900 outline-hidden hover:bg-light-200 focus-visible:bg-light-200 disabled:opacity-60 dark:text-dark-1000 dark:hover:bg-dark-300 dark:focus-visible:bg-dark-300"
    >
      <span className="max-w-full shrink-0 truncate font-medium">{name}</span>
      {folder && (
        <span className="min-w-0 truncate text-xs text-light-900 dark:text-dark-900">
          {folder}
        </span>
      )}
    </button>
  );
}

/** Fork addition. Chooses a file on GitHub, by name or with a link to it. */
export default function GitHubFilePicker({
  workspacePublicId,
  isForPages = false,
  onPick,
}: {
  workspacePublicId: string;
  /** For the workspace's Pages, which everyone in it can read. */
  isForPages?: boolean;
  /** Adds it. What it throws is explained here. */
  onPick: (url: string) => Promise<unknown>;
}) {
  const { closeModal } = useModal();
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState(() => lastRepository(workspacePublicId));
  const [isAdding, setIsAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [words] = useDebounce(query.trim(), 200);

  const accounts = useGetGitHubAccounts(workspacePublicId, {
    query: { select: (res) => res.data, retry: false },
  });
  const repositories = (accounts.data?.results ?? []).flatMap(
    (account) => account.repositories ?? [],
  );
  const repository =
    repositories.find((name) => name === chosen) ?? repositories[0];
  const isLink = /^https?:\/\//i.test(query.trim());

  const files = useGetGitHubFiles(
    workspacePublicId,
    { repository: repository ?? "", query: words },
    {
      query: {
        enabled: !!repository && !isLink && !/^https?:\/\//i.test(words),
        select: (res) => res.data,
        placeholderData: keepPreviousData,
        retry: false,
      },
    },
  );

  const choose = (name: string) => {
    setChosen(name);
    setProblem(null);
    try {
      localStorage.setItem(`${LAST_REPOSITORY}:${workspacePublicId}`, name);
    } catch {
      // Then the first one is open next time.
    }
  };

  const pick = (url: string) => {
    if (isAdding) return;
    setIsAdding(true);
    setProblem(null);
    onPick(url).then(closeModal, (error: unknown) => {
      setIsAdding(false);
      setProblem(gitHubErrorMessage(error));
    });
  };

  const results = files.data?.results ?? [];
  const list = () => {
    if (isLink)
      return (
        <div className="p-2">
          <FileRow
            name={isAdding ? t`Adding...` : t`Show the file at this link`}
            disabled={isAdding}
            onClick={() => pick(query.trim())}
          />
        </div>
      );
    if (files.isError)
      return <p className={textClass}>{gitHubErrorMessage(files.error)}</p>;
    if (!files.data) return <p className={textClass}>{t`Loading...`}</p>;
    if (!results.length)
      return <p className={textClass}>{t`No Markdown or text files found.`}</p>;
    return (
      <div className="max-h-[min(340px,45vh)] overflow-y-auto overscroll-contain p-2">
        {results.map(({ path, url }) => (
          <FileRow
            key={path}
            name={path.split("/").pop() ?? path}
            folder={path.split("/").slice(0, -1).join("/")}
            disabled={isAdding}
            onClick={() => pick(url)}
          />
        ))}
        {files.data.hasMore && (
          <p className="px-3 py-2 text-xs text-light-900 dark:text-dark-900">
            {t`There are more. Type a part of the name to find it.`}
          </p>
        )}
      </div>
    );
  };

  return (
    <div>
      <div className="flex items-center justify-between px-5 pt-5 pb-4">
        <h2 className="text-sm font-semibold text-neutral-900 dark:text-dark-1000">
          {t`Show a file from GitHub`}
        </h2>
        <button
          type="button"
          aria-label={t`Close`}
          className="rounded-md p-1 hover:bg-light-200 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-light-700 dark:hover:bg-dark-300 dark:focus-visible:ring-dark-700"
          onClick={closeModal}
        >
          <HiXMark size={16} className="text-light-900 dark:text-dark-900" />
        </button>
      </div>

      {accounts.isPending ? (
        <p className={textClass}>{t`Loading...`}</p>
      ) : accounts.isError || !accounts.data.isSetUp ? (
        <p className={textClass}>
          {accounts.isError
            ? gitHubErrorMessage(accounts.error)
            : gitHubMessage("not_set_up")}
        </p>
      ) : !repository ? (
        <p className={textClass}>
          {t`No repositories are connected to this workspace yet.`}{" "}
          <Link
            href="/settings/integrations"
            onClick={closeModal}
            className="font-medium text-light-1000 underline underline-offset-2 dark:text-dark-1000"
          >
            {t`Connect GitHub`}
          </Link>
        </p>
      ) : (
        <>
          <form
            className="flex flex-col gap-2 px-5"
            onSubmit={(event) => {
              event.preventDefault();
              const [only] = results;
              if (isLink) pick(query.trim());
              else if (only && results.length === 1) pick(only.url);
            }}
          >
            {repositories.length > 1 && (
              <SelectMenu
                ariaLabel={t`Repository`}
                selectedKey={repository}
                options={repositories.map((name) => ({
                  key: name,
                  value: name,
                }))}
                onSelect={choose}
                className="flex h-9 w-full items-center gap-2 rounded-md border border-light-600 px-3 text-sm text-light-1000 dark:border-dark-600 dark:text-dark-1000"
              >
                <FaGithub className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{repository}</span>
                <HiChevronDown
                  className="h-4 w-4 shrink-0 text-light-900 dark:text-dark-900"
                  aria-hidden="true"
                />
              </SelectMenu>
            )}
            <Input
              autoFocus
              aria-label={t`Find a file`}
              placeholder={t`Find a file, or paste a link to it`}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setProblem(null);
              }}
            />
          </form>
          {problem && (
            <p
              role="alert"
              className="px-5 pt-3 text-xs text-red-600 dark:text-red-400"
            >
              {problem}
            </p>
          )}
          <div
            aria-busy={files.isFetching || isAdding}
            className={twMerge(
              "mt-2 min-h-24",
              files.isPlaceholderData && "opacity-75",
            )}
          >
            {list()}
          </div>
        </>
      )}
      <p className="border-t border-light-400 px-5 py-3 text-xs text-light-900 dark:border-dark-400 dark:text-dark-900">
        {isForPages
          ? t`Everyone in this workspace will be able to read the file, also without a GitHub account.`
          : t`Everyone who can see this board will be able to read the file, also without a GitHub account. Visitors of a public board never see it.`}
      </p>
    </div>
  );
}
