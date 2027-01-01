import type { Editor } from "@tiptap/react";
import { t } from "@lingui/core/macro";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";

import type { GitHubFileDtoOutput } from "@kan/api-client/hooks";
import {
  useGetGitHubFile,
  useStartGitHubReaderSignIn,
} from "@kan/api-client/hooks";

import type { FileLinks } from "~/utils/githubFile";
import Button from "~/components/Button";
import PageEditor from "~/components/PageEditor";
import { usePopup } from "~/providers/popup";
import { getApiErrorCode } from "~/utils/apiError";
import {
  firstPart,
  hasFileLinks,
  headerDetails,
  readable,
  textAndLinks,
} from "~/utils/githubFile";

/** Read again this often while it is on screen, for changes made on GitHub. */
const REFRESH_MS = 45_000;

const mutedClass = "text-xs text-light-900 dark:text-dark-900";
const linkClass =
  "rounded-sm font-medium underline-offset-2 outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-light-700 dark:focus-visible:ring-dark-700";

export const useGitHubFile = (filePublicId: string) =>
  useGetGitHubFile(filePublicId, {
    query: {
      select: (res) => res.data,
      refetchInterval: REFRESH_MS,
      staleTime: REFRESH_MS / 3,
      retry: false,
    },
  });

/** Why a file can't be shown or added, in words. */
export function gitHubMessage(code: string | undefined) {
  switch (code) {
    case "restricted":
      return t`This file is marked as restricted, so it isn't shown here.`;
    case "missing":
      return t`There is no such file on GitHub. It may have been moved, renamed or deleted.`;
    case "not_connected":
      return t`This workspace can't read that repository. An admin can connect it in the settings, under Integrations.`;
    case "too_large":
      return t`This file is too big to show here.`;
    case "not_text":
      return t`Only Markdown and text files can be shown.`;
    case "not_a_file":
      return t`That isn't a link to a file on GitHub.`;
    case "not_set_up":
      return t`GitHub isn't set up on this server yet.`;
    case "sign_in_expired":
      return t`That took too long. Please connect GitHub again.`;
    case "unavailable":
      return t`GitHub didn't answer. Please try again in a moment.`;
    default:
      return t`Please try again.`;
  }
}

export const gitHubErrorMessage = (error: unknown) =>
  gitHubMessage(getApiErrorCode(error));

const linksOf = (file: GitHubFileDtoOutput): FileLinks => ({
  canOpen: file.linkAccess === "ok",
  urls: new Map(file.links.map(({ target, url }) => [target, url])),
});

/** For someone GitHub has to know before the links in the file open. */
export function LinkSignIn({ file }: { file: GitHubFileDtoOutput }) {
  const { showPopup } = usePopup();
  const start = useStartGitHubReaderSignIn({
    mutation: {
      onSuccess: ({ data }) => window.location.assign(data.url),
      onError: (error) =>
        showPopup({
          header: t`Unable to sign in to GitHub`,
          message: gitHubErrorMessage(error),
          icon: "error",
        }),
    },
  });
  const isNeeded =
    ["sign_in", "no_access"].includes(file.linkAccess) &&
    hasFileLinks(`${file.header}\n${file.content}`);
  if (!isNeeded) return null;
  return (
    <button
      type="button"
      disabled={start.isPending}
      onClick={() =>
        start.mutate({
          data: { path: window.location.pathname + window.location.search },
        })
      }
      className={twMerge(mutedClass, linkClass)}
    >
      {file.linkAccess === "sign_in"
        ? t`Sign in to GitHub to open the links`
        : t`Use another GitHub account to open the links`}
    </button>
  );
}

/** What the file says about itself at the top, out of the way until asked for. */
export function FileDetails({ file }: { file: GitHubFileDtoOutput }) {
  const { header } = file;
  const [isOpen, setIsOpen] = useState(false);
  const details = useMemo(() => headerDetails(header), [header]);
  const links = useMemo(() => linksOf(file), [file]);
  if (!details.length) return null;
  return (
    <>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className={twMerge(mutedClass, linkClass)}
      >
        {isOpen ? t`Hide details` : t`Details`}
      </button>
      {isOpen && (
        <dl className="mt-1 grid w-full basis-full grid-cols-[minmax(80px,auto)_1fr] gap-x-4 gap-y-1.5 rounded-md bg-light-100 px-3 py-2.5 text-xs dark:bg-dark-200">
          {details.map(({ name, value }, index) => (
            <div key={index} className="contents">
              <dt className="text-light-900 dark:text-dark-900">{name}</dt>
              <dd className="min-w-0 break-words text-light-1000 dark:text-dark-1000">
                {textAndLinks(value, links).map(({ text, url }, part) =>
                  url ? (
                    <a
                      key={part}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-2"
                    >
                      {text}
                    </a>
                  ) : (
                    text
                  ),
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

/** The file's text, or why it isn't there. */
export function FileText({
  file,
  onReady,
}: {
  file: GitHubFileDtoOutput;
  onReady?: (editor: Editor | null) => void;
}) {
  const [showsAll, setShowsAll] = useState(false);
  const { text, start, isPlain } = useMemo(() => {
    const isPlain = /\.txt$/i.test(file.path);
    const text = isPlain
      ? file.content.trimEnd()
      : readable(file.content, file.title, file.url, linksOf(file));
    return { text, start: firstPart(text), isPlain };
  }, [file]);

  if (file.status !== "ok")
    return (
      <p className="rounded-md border border-light-600 bg-light-200 px-3 py-2.5 text-sm text-neutral-900 dark:border-dark-500 dark:bg-dark-300 dark:text-dark-1000">
        {gitHubMessage(file.status)}
      </p>
    );

  const shown = showsAll ? text : (start ?? text);
  return (
    <>
      {!text && (
        <p className={twMerge(mutedClass, "text-sm")}>{t`Empty file`}</p>
      )}
      {isPlain ? (
        <pre className="font-mono text-[13px] leading-6 break-words whitespace-pre-wrap text-light-1000 dark:text-dark-1000">
          {shown}
        </pre>
      ) : (
        <PageEditor
          content={shown}
          label={file.title}
          onReady={onReady}
          isCompact
        />
      )}
      {start !== null && !showsAll && (
        <div className="mt-4">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowsAll(true)}
          >
            {t`Show all`}
          </Button>
        </div>
      )}
    </>
  );
}

/** Keeps something long short until it is asked for. */
export function Collapsible({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const [isLong, setIsLong] = useState(false);
  const content = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = content.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      // A few lines more aren't worth a button.
      setIsLong(element.offsetHeight > 380),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const isCut = isLong && !isOpen;
  return (
    <>
      <div
        className={twMerge(
          "relative",
          isCut &&
            "max-h-80 overflow-hidden mask-[linear-gradient(black_calc(100%-5rem),transparent)]",
        )}
        // What can't be seen can't be reached with the keyboard either.
        onFocus={isCut ? () => setIsOpen(true) : undefined}
      >
        <div ref={content}>{children}</div>
      </div>
      {isLong && (
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className={twMerge(
            linkClass,
            "mt-2 text-[13px] text-light-1000 dark:text-dark-1000",
          )}
        >
          {isOpen ? t`Show less` : t`Show all`}
        </button>
      )}
    </>
  );
}
