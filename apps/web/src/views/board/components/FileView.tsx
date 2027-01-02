import type { Editor } from "@tiptap/react";
import { t } from "@lingui/core/macro";
import { formatDistanceToNow } from "date-fns";
import { useState } from "react";
import { FaGithub } from "react-icons/fa";
import {
  HiBars3BottomLeft,
  HiEllipsisHorizontal,
  HiOutlineArrowRightCircle,
  HiOutlineLink,
  HiOutlinePencilSquare,
  HiOutlineTrash,
} from "react-icons/hi2";
import { TbViewportNarrow, TbViewportWide } from "react-icons/tb";

import type { BoardTab, PageActions } from "../boardTabs";
import type { MenuEntry } from "~/components/MenuEntries";
import Dropdown from "~/components/Dropdown";
import {
  FileDetails,
  FileText,
  LinkSignIn,
  useGitHubFile,
} from "~/components/GitHubFile";
import PageOutline from "~/components/PageEditor/PageOutline";
import { useLocalisation } from "~/hooks/useLocalisation";
import { useStoredFlag } from "~/hooks/useStoredFlag";
import { getApiErrorStatus } from "~/utils/apiError";
import {
  BarButton,
  barButtonClass,
  PageSheet,
  PageSkeleton,
  PageText,
  PageTitle,
} from "./PageView";

/** Fork addition. A tab that shows a file on GitHub. It is changed there. */
export default function FileView({
  tab,
  actions,
  canEditBoard,
}: {
  tab: BoardTab;
  actions: PageActions;
  canEditBoard: boolean;
}) {
  const { dateLocale } = useLocalisation();
  const { data: file, error } = useGitHubFile(tab.publicId);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [hasOutline, setHasOutline] = useStoredFlag("kan_page-outline");
  const { moveTo } = actions;

  if (!file)
    return (
      <PageSheet>
        {error ? (
          <p className="p-8 text-sm text-light-950 dark:text-dark-950">
            {getApiErrorStatus(error) === 404
              ? t`This page was removed.`
              : t`Unable to load this page. Please try again.`}
          </p>
        ) : (
          <PageSkeleton />
        )}
      </PageSheet>
    );

  const changed =
    file.updatedAt &&
    formatDistanceToNow(new Date(file.updatedAt), {
      addSuffix: true,
      locale: dateLocale,
    });
  const menu: MenuEntry[][] = [
    [
      {
        label: t`Open on GitHub`,
        icon: <FaGithub />,
        action: () => window.open(file.url, "_blank", "noopener"),
      },
      {
        label: t`Copy link`,
        icon: <HiOutlineLink />,
        action: () => void actions.copyLink(tab),
      },
    ],
    canEditBoard
      ? [
          {
            label: tab.isNarrow ? t`Use the full width` : t`Use a narrow width`,
            icon: tab.isNarrow ? <TbViewportWide /> : <TbViewportNarrow />,
            action: () => actions.setNarrow(tab, !tab.isNarrow),
          },
        ]
      : [],
    canEditBoard
      ? [
          ...(moveTo
            ? [
                {
                  label: moveTo.label,
                  icon: <HiOutlineArrowRightCircle />,
                  action: () => moveTo.open(tab),
                },
              ]
            : []),
          {
            label: actions.removeLabel,
            icon: <HiOutlineTrash />,
            isDanger: true,
            action: () => actions.remove(tab),
          },
        ]
      : [],
  ];

  return (
    <PageSheet>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex h-11 shrink-0 items-center gap-1 border-b border-light-300 px-2 dark:border-dark-300">
          {editor && (
            <BarButton
              label={t`Outline`}
              icon={<HiBars3BottomLeft />}
              isOn={hasOutline}
              onClick={() => setHasOutline(!hasOutline)}
            />
          )}
          <a
            href={file.url}
            target="_blank"
            rel="noopener noreferrer"
            title={t`Open on GitHub`}
            className="flex min-w-0 items-center gap-1.5 rounded-[5px] px-2 py-1 text-xs text-light-900 outline-hidden hover:text-light-1000 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-900 dark:hover:text-dark-1000 dark:focus-visible:ring-dark-700"
          >
            <FaGithub className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {file.repository}/{file.path}
            </span>
          </a>
          <span className="flex-1" />
          {file.status === "ok" && (
            <a
              href={file.editUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={barButtonClass}
            >
              <HiOutlinePencilSquare className="h-4 w-4" aria-hidden="true" />
              {t`Edit on GitHub`}
            </a>
          )}
          <Dropdown
            items={menu}
            ariaLabel={t`Page options`}
            menuGap="md"
            buttonClassName="h-8 w-8"
          >
            <HiEllipsisHorizontal className="h-5 w-5 text-light-950 dark:text-dark-950" />
          </Dropdown>
        </div>
        <div className="relative flex min-h-0 flex-1 @max-[800px]/page:flex-col">
          {hasOutline && editor && (
            <div className="w-60 shrink-0 overflow-y-auto border-r border-light-300 px-2 py-4 @max-[800px]/page:max-h-44 @max-[800px]/page:w-full @max-[800px]/page:border-r-0 @max-[800px]/page:border-b @max-[800px]/page:py-3 dark:border-dark-300">
              <PageOutline editor={editor} />
            </div>
          )}
          <PageText isNarrow={tab.isNarrow}>
            <PageTitle>{file.title}</PageTitle>
            <div className="mt-1 mb-5 flex min-h-4 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-light-900 dark:text-dark-900">
              {changed && <p>{t`Changed ${changed}`}</p>}
              <LinkSignIn file={file} />
              <FileDetails file={file} />
            </div>
            <FileText file={file} onReady={setEditor} />
          </PageText>
        </div>
      </div>
    </PageSheet>
  );
}
