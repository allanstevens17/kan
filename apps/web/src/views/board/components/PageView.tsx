import type { Editor } from "@tiptap/react";
import type { ReactNode } from "react";
import { plural, t } from "@lingui/core/macro";
import { format, formatDistanceToNow } from "date-fns";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  HiBars3BottomLeft,
  HiChevronRight,
  HiEllipsisHorizontal,
  HiOutlineArrowDownTray,
  HiOutlineArrowPath,
  HiOutlineArrowRightCircle,
  HiOutlineChatBubbleLeft,
  HiOutlineClipboard,
  HiOutlineClock,
  HiOutlineDocumentDuplicate,
  HiOutlineEye,
  HiOutlineEyeSlash,
  HiOutlineLink,
  HiOutlinePaperClip,
  HiOutlineQuestionMarkCircle,
  HiOutlineTrash,
  HiXMark,
} from "react-icons/hi2";
import { TbViewportNarrow, TbViewportWide } from "react-icons/tb";
import { twMerge } from "tailwind-merge";

import {
  useGetPage,
  useGetPageVersion,
  useGetPageVersions,
} from "@kan/api-client/hooks";
import { questionIdsIn } from "@kan/shared/questions";
import { MAX_PICTURES, widgetFilesIn } from "@kan/shared/widgets";

import type { BoardTab, PageActions } from "../boardTabs";
import type { MenuEntry } from "~/components/MenuEntries";
import type { PageAddition } from "~/components/PageEditor";
import type { SaveWidget } from "~/components/Widgets/WidgetsContext";
import type { Page } from "~/hooks/usePageSaver";
import Button from "~/components/Button";
import Dropdown from "~/components/Dropdown";
import FileDropOverlay from "~/components/FileDropOverlay";
import Modal from "~/components/modal";
import PageEditor from "~/components/PageEditor";
import PageOutline from "~/components/PageEditor/PageOutline";
import PageToolbar from "~/components/PageEditor/PageToolbar";
import { insertQuestion } from "~/components/PageEditor/questionNode";
import { insertWidget } from "~/components/PageEditor/widgetNode";
import QuestionForm from "~/components/Questions/QuestionForm";
import {
  QuestionsProvider,
  useQuestionsOnPage,
} from "~/components/Questions/QuestionsContext";
import QuestionsPanel from "~/components/Questions/QuestionsPanel";
import { isWaitingForYou } from "~/components/Questions/questionText";
import { tabName } from "~/components/TabLink";
import TitleField from "~/components/TitleField";
import WidgetForm from "~/components/Widgets/WidgetForm";
import { WidgetsProvider } from "~/components/Widgets/WidgetsContext";
import { useCopy } from "~/hooks/useCopy";
import { useFileDrop } from "~/hooks/useFileDrop";
import { useLocalisation } from "~/hooks/useLocalisation";
import { usePageAttachments } from "~/hooks/usePageAttachments";
import { usePageSaver } from "~/hooks/usePageSaver";
import { useStoredFlag } from "~/hooks/useStoredFlag";
import { useUploads } from "~/hooks/useUploads";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { actorName } from "~/utils/agents";
import { getApiErrorStatus } from "~/utils/apiError";
import { AttachmentThumbnails } from "~/views/card/components/AttachmentThumbnails";
import { fileName, MAX_TAB_NAME_LENGTH, pageAsMarkdown } from "../boardTabs";
import DeleteAgentNote from "./DeleteAgentNote";
import DeletePageAttachment from "./DeletePageAttachment";
import PageAgentNotes from "./PageAgentNotes";
import PageComments from "./PageComments";
import PageUpkeep from "./PageUpkeep";
import StopUpkeep from "./StopUpkeep";

const ASK_MODAL = "PAGE_QUESTION";
const DELETE_FILE_MODAL = "DELETE_PAGE_ATTACHMENT";
const DELETE_NOTE_MODAL = "DELETE_AGENT_NOTE";
const WIDGET_MODAL = "PAGE_WIDGET";
const STOP_UPKEEP_MODAL = "STOP_PAGE_UPKEEP";
const MAX_LENGTH = 100_000;
/** What opens a page at one of its questions. */
const QUESTION_HASH = "#question-";
// As in the classes below: under this there is no room for a panel beside it.
const PANEL_COVERS_PX = 800;

type Panel = "questions" | "comments" | "history";

const panelName = (panel: Panel) =>
  ({
    questions: t`Questions`,
    comments: t`Comments`,
    history: t`History`,
  })[panel];

type Version = NonNullable<Page["version"]>;

const savedBy = (version: Version) =>
  version.savedBy
    ? actorName(version.savedBy.name ?? t`Someone`, version.savedBy.agent)
    : t`Someone`;

const mutedClass = "text-xs text-light-900 dark:text-dark-900";

/** What was on the page before, newest first. */
function History({
  pagePublicId,
  isNewestHere,
  openVersion,
  onChoose,
}: {
  pagePublicId: string;
  /** Whether the newest version is the one on the page. */
  isNewestHere: boolean;
  openVersion: string | null;
  onChoose: (versionPublicId: string | null) => void;
}) {
  const { dateLocale } = useLocalisation();
  const { data: versions } = useGetPageVersions(pagePublicId, {
    query: { select: (res) => res.data.results },
  });

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
      {versions?.length === 0 && (
        <p className={twMerge(mutedClass, "p-3 text-sm")}>
          {t`Nothing written yet`}
        </p>
      )}
      {versions?.map((version, index) => {
        const isNow = index === 0 && isNewestHere;
        const isOpen = isNow ? !openVersion : version.publicId === openVersion;
        return (
          <button
            key={version.publicId}
            type="button"
            aria-pressed={isOpen}
            onClick={() => onChoose(isNow ? null : version.publicId)}
            className={twMerge(
              "block w-full rounded-md px-3 py-2 text-left text-[13px] text-neutral-900 outline-hidden hover:bg-light-200 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-1000 dark:hover:bg-dark-300 dark:focus-visible:ring-dark-700",
              isOpen && "bg-light-200 dark:bg-dark-300",
            )}
          >
            {isNow
              ? t`Now on the page`
              : format(new Date(version.savedAt), "PP p", {
                  locale: dateLocale,
                })}
            <span className={twMerge(mutedClass, "block truncate")}>
              {savedBy(version)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function Notice({
  children,
  actions,
}: {
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div
      role="alert"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-light-600 bg-light-200 px-3 py-2.5 text-sm text-neutral-900 dark:border-dark-500 dark:bg-dark-300 dark:text-dark-1000"
    >
      <div className="min-w-0 flex-1 basis-64">{children}</div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}

function OldVersion({
  page,
  versionPublicId,
  onRestore,
  onClose,
  onReady,
}: {
  page: Page;
  versionPublicId: string;
  /** Not there without the right to. */
  onRestore?: () => Promise<unknown>;
  onClose: () => void;
  onReady: (editor: Editor | null) => void;
}) {
  const { dateLocale } = useLocalisation();
  const { showPopup } = usePopup();
  const [isRestoring, setIsRestoring] = useState(false);
  const { data: version } = useGetPageVersion(page.publicId, versionPublicId, {
    query: { select: (res) => res.data },
  });
  if (!version) return null;
  const when = format(new Date(version.savedAt), "PP p", {
    locale: dateLocale,
  });

  return (
    <>
      <Notice
        actions={
          <>
            <Button size="sm" variant="secondary" onClick={onClose}>
              {t`Close`}
            </Button>
            {onRestore && (
              <Button
                size="sm"
                isLoading={isRestoring}
                onClick={() => {
                  setIsRestoring(true);
                  onRestore().then(onClose, () => {
                    setIsRestoring(false);
                    showPopup({
                      header: t`Unable to bring this version back`,
                      message: t`Please try again.`,
                      icon: "error",
                    });
                  });
                }}
              >
                {t`Bring this version back`}
              </Button>
            )}
          </>
        }
      >
        {t`The page as ${savedBy(version)} saved it on ${when}.`}
      </Notice>
      <PageEditor
        key={versionPublicId}
        content={version.content}
        label={page.name}
        onReady={onReady}
      />
    </>
  );
}

export const barButtonClass =
  "relative flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-[5px] px-2 text-xs font-medium text-light-950 outline-hidden hover:bg-light-200 focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-950 dark:hover:bg-dark-300 dark:focus-visible:ring-dark-700";
const barButtonOnClass = "bg-light-300 text-light-1000 dark:bg-dark-400";

export function BarButton({
  label,
  icon,
  isOn,
  hasText,
  count,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  isOn: boolean;
  /** Where there is room for it. */
  hasText?: boolean;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={isOn}
      title={label}
      onClick={onClick}
      className={twMerge(barButtonClass, isOn && barButtonOnClass)}
    >
      <span className="[&>svg]:h-4 [&>svg]:w-4">{icon}</span>
      {hasText && (
        <span className="@max-[800px]/page:hidden" aria-hidden="true">
          {label}
        </span>
      )}
      {!!count && <span className="tabular-nums">{count}</span>}
    </button>
  );
}

interface WidgetInForm {
  kind?: "embed" | "cards";
  source?: string;
  onSave: SaveWidget;
}

const inGroups = <T,>(all: T[], size: number) =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, place) =>
    all.slice(place * size, (place + 1) * size),
  );

/** Which widget shows each of these files, in the order they come. */
const byWidgetType = (files: File[]) => {
  const typeOf = ({ type, name }: File) => {
    if (type.startsWith("image/")) return "pictures";
    if (type.startsWith("video/")) return "video";
    if (type.startsWith("audio/")) return "audio";
    return type === "text/html" || /\.html?$/i.test(name) ? "html" : null;
  };
  const groups = new Map<ReturnType<typeof typeOf>, File[]>();
  for (const file of files)
    groups.set(typeOf(file), [...(groups.get(typeOf(file)) ?? []), file]);
  return groups;
};

function LoadedPage({
  page,
  tab,
  actions,
  board,
  canEdit,
  canEditBoard,
  isTemplate,
}: PageViewProps & { page: Page }) {
  const { dateLocale } = useLocalisation();
  const { showPopup } = usePopup();
  const copy = useCopy();
  const { text, status, saver } = usePageSaver(page);
  const name = tabName(tab);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [hasOutline, setHasOutline] = useStoredFlag("kan_page-outline");
  const { isOpen, modalContentType, entityId, entityLabel, openModal } =
    useModal();
  const questions = useQuestionsOnPage()?.questions;
  const [panel, setPanel] = useState<Panel | null>(() =>
    // From the email to whoever was mentioned in one.
    window.location.hash === "#comments" ? "comments" : null,
  );
  const [oldVersion, setOldVersion] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);

  const togglePanel = (which: Panel) =>
    setPanel((open) => (open === which ? null : which));

  const uncoverPage = () => {
    if (sheet.current && sheet.current.offsetWidth <= PANEL_COVERS_PX)
      setPanel(null);
  };
  const chooseVersion = (versionPublicId: string | null) => {
    setOldVersion(versionPublicId);
    uncoverPage();
  };
  const ask =
    canEdit && !isTemplate && !oldVersion
      ? () => openModal(ASK_MODAL)
      : undefined;
  const { attachments, reload } = usePageAttachments(page.publicId);
  const shown = new Set([
    ...widgetFilesIn(text),
    ...(questions ?? []).flatMap(({ publicId, options }) =>
      questionIdsIn(text).includes(publicId)
        ? options.map(({ image }) => image)
        : [],
    ),
  ]);
  const shownFiles = attachments.filter(({ publicId }) => shown.has(publicId));
  const otherFiles = attachments.filter(({ publicId }) => !shown.has(publicId));
  const deleteFile = ({
    publicId,
    originalFilename,
  }: {
    publicId: string;
    originalFilename: string | null;
  }) => openModal(DELETE_FILE_MODAL, publicId, originalFilename ?? "");
  const { upload, uploading } = useUploads(
    `/pages/${encodeURIComponent(page.publicId)}/attachments`,
    reload,
  );
  const canAttach = canEdit && !isTemplate && !oldVersion;
  const [widget, setWidget] = useState<WidgetInForm | null>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const editWidget = useCallback(
    (source: string, onSave: SaveWidget) => {
      setWidget({ source, onSave });
      openModal(WIDGET_MODAL);
    },
    [openModal],
  );
  const add = (what: PageAddition) => {
    if (what === "media") return mediaInput.current?.click();
    setWidget({
      kind: what,
      onSave: (source) => {
        if (!editor) return false;
        insertWidget(editor, source);
        return true;
      },
    });
    openModal(WIDGET_MODAL);
  };
  const addMedia = async (files: File[]) => {
    for (const [type, chosen] of byWidgetType(files)) {
      const ids = await upload(chosen);
      if (!editor || !ids.length) continue;
      for (const source of type === "pictures"
        ? inGroups(ids, MAX_PICTURES).map((some) => ({
            type,
            items: some.map((file) => ({ file })),
          }))
        : type
          ? ids.map((file) => ({ type, file }))
          : [])
        insertWidget(editor, JSON.stringify(source));
    }
  };
  const fileInput = useRef<HTMLInputElement>(null);
  const filesBox = useRef<HTMLElement>(null);
  const attach = (files: File[]) => {
    void upload(files);
    // They go under the text, which can be far from here.
    setTimeout(() => filesBox.current?.scrollIntoView({ block: "nearest" }));
  };
  const { isOver, dropProps } = useFileDrop(attach, canAttach);
  const idsInText = questionIdsIn(text);
  const waiting = questions?.filter(
    (question) =>
      idsInText.includes(question.publicId) && isWaitingForYou(question),
  ).length;
  const showQuestion = (questionPublicId: string) => {
    sheet.current
      ?.querySelector(`[data-question="${questionPublicId}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
    uncoverPage();
  };
  const sheet = useRef<HTMLDivElement>(null);

  // From My tasks to the first question that waits, once it is there to go to.
  const hasGone = useRef(false);
  const isReady = !!editor && !!questions;
  useEffect(() => {
    const { hash } = window.location;
    if (!isReady || hasGone.current || !hash.startsWith(QUESTION_HASH)) return;
    hasGone.current = true;
    // After the questions are drawn, and so as tall as they will be.
    setTimeout(() => showQuestion(hash.slice(QUESTION_HASH.length)), 100);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady]);

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([pageAsMarkdown(name, text)], { type: "text/markdown" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fileName(name)}.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url));
  };

  const resolve = (keep: "mine" | "theirs") => {
    setIsResolving(true);
    saver
      .resolve(keep)
      .then(() => setOldVersion(null))
      .catch(() =>
        showPopup({
          header: t`Unable to save the page`,
          message: t`Please try again.`,
          icon: "error",
        }),
      )
      .finally(() => setIsResolving(false));
  };

  const statusText = () => {
    if (status === "saving" || status === "unsaved") return t`Saving...`;
    if (status === "failed") return t`Not saved yet. Trying again...`;
    if (status !== "saved") return t`Not saved`;
    if (!page.version) return null;
    const ago = formatDistanceToNow(new Date(page.version.savedAt), {
      addSuffix: true,
      locale: dateLocale,
    });
    return t`Saved ${ago} by ${savedBy(page.version)}`;
  };

  const showWith = (children: ReactNode) => (
    <WidgetsProvider
      pagePublicId={page.publicId}
      onEdit={canAttach ? editWidget : undefined}
    >
      {children}
    </WidgetsProvider>
  );
  const isPublicBoard = board.visibility === "public";
  const { moveTo, setPublic } = actions;
  const menu: MenuEntry[][] = [
    // The toolbar has it too, but out of sight when there is little room.
    canAttach
      ? [
          {
            label: t`Attach files`,
            icon: <HiOutlinePaperClip />,
            action: () => fileInput.current?.click(),
          },
        ]
      : [],
    [
      ...(canEditBoard
        ? [
            {
              label: t`Duplicate page`,
              icon: <HiOutlineDocumentDuplicate />,
              action: () => void actions.duplicate(tab),
            },
          ]
        : []),
      {
        label: t`Copy link`,
        icon: <HiOutlineLink />,
        action: () => void actions.copyLink(tab),
      },
      {
        label: t`Copy as Markdown`,
        icon: <HiOutlineClipboard />,
        action: () =>
          void copy(pageAsMarkdown(name, text), {
            header: t`Page copied`,
            message: t`Paste it anywhere that reads Markdown.`,
          }),
      },
      {
        label: t`Download as Markdown`,
        icon: <HiOutlineArrowDownTray />,
        action: download,
      },
    ],
    canEdit && page.upkeep
      ? [
          {
            label: t`Stop the updates by an agent`,
            icon: <HiOutlineArrowPath />,
            action: () => openModal(STOP_UPKEEP_MODAL),
          },
        ]
      : [],
    canEditBoard
      ? [
          {
            label: tab.isNarrow ? t`Use the full width` : t`Use a narrow width`,
            icon: tab.isNarrow ? <TbViewportWide /> : <TbViewportNarrow />,
            action: () => actions.setNarrow(tab, !tab.isNarrow),
          },
          ...(setPublic && (isPublicBoard || tab.isPublic)
            ? [
                {
                  label: tab.isPublic
                    ? t`Hide from visitors`
                    : t`Show to visitors of this board`,
                  icon: tab.isPublic ? <HiOutlineEyeSlash /> : <HiOutlineEye />,
                  action: () => setPublic(tab, !tab.isPublic),
                },
              ]
            : []),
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
    <div
      ref={sheet}
      className="relative flex min-h-0 flex-1 flex-col"
      {...dropProps}
    >
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-light-300 px-2 dark:border-dark-300">
        <BarButton
          label={t`Outline`}
          icon={<HiBars3BottomLeft />}
          isOn={hasOutline}
          onClick={() => setHasOutline(!hasOutline)}
        />
        {canEdit && editor && !oldVersion ? (
          <>
            <span
              aria-hidden="true"
              className="mx-1 h-5 w-px shrink-0 bg-light-500 dark:bg-dark-500"
            />
            <PageToolbar
              editor={editor}
              onAsk={ask}
              onAttach={
                canAttach ? () => fileInput.current?.click() : undefined
              }
            />
          </>
        ) : (
          <span className="flex-1" />
        )}
        {!isTemplate && (
          <BarButton
            label={t`Questions`}
            icon={<HiOutlineQuestionMarkCircle />}
            isOn={panel === "questions"}
            hasText
            count={waiting}
            onClick={() => togglePanel("questions")}
          />
        )}
        {!isTemplate && (
          <BarButton
            label={t`Comments`}
            icon={<HiOutlineChatBubbleLeft />}
            isOn={panel === "comments"}
            hasText
            count={page.commentCount}
            onClick={() => togglePanel("comments")}
          />
        )}
        <BarButton
          label={t`History`}
          icon={<HiOutlineClock />}
          isOn={panel === "history"}
          hasText
          onClick={() => togglePanel("history")}
        />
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
          {canEditBoard ? (
            <h1>
              <TitleField
                key={tab.publicId}
                title={name}
                label={t`Page title`}
                maxLength={MAX_TAB_NAME_LENGTH}
                canEdit
                className="text-2xl"
                onSave={(title) => actions.rename(tab, title)}
              />
            </h1>
          ) : (
            <PageTitle>{name}</PageTitle>
          )}
          <p role="status" className={twMerge(mutedClass, "mt-1 mb-5 min-h-4")}>
            {statusText()}
            {attachments.length > 0 && (
              <>
                {statusText() && " · "}
                <button
                  type="button"
                  onClick={() =>
                    filesBox.current?.scrollIntoView({
                      block: "center",
                      behavior: "smooth",
                    })
                  }
                  className="underline-offset-2 hover:underline"
                >
                  {plural(attachments.length, {
                    one: "# attachment",
                    other: "# attachments",
                  })}
                </button>
              </>
            )}
          </p>
          {page.upkeep && <PageUpkeep upkeep={page.upkeep} />}
          <PageAgentNotes
            notes={page.agentNotes}
            onDelete={
              canEdit
                ? ({ publicId, writtenBy }) =>
                    openModal(DELETE_NOTE_MODAL, publicId, writtenBy)
                : undefined
            }
          />
          {status === "conflict" && (
            <Notice
              actions={
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={isResolving}
                    onClick={() => resolve("theirs")}
                  >
                    {t`Use theirs`}
                  </Button>
                  <Button
                    size="sm"
                    disabled={isResolving}
                    onClick={() => resolve("mine")}
                  >
                    {t`Keep mine`}
                  </Button>
                </>
              }
            >
              <p className="font-medium">
                {t`Someone else changed this page while you were writing.`}
              </p>
              <p className={mutedClass}>
                {t`You can read theirs at the top of History. Whichever you choose, the other one stays there.`}
              </p>
            </Notice>
          )}
          {status === "refused" && (
            <Notice>
              {text.length > MAX_LENGTH
                ? t`This page is too long to save. Move a part of it to another page.`
                : t`This page can't be saved. It may have been removed, or you may no longer be allowed to change it. Copy what you wrote before you leave.`}
            </Notice>
          )}
          {showWith(
            oldVersion ? (
              <OldVersion
                page={page}
                versionPublicId={oldVersion}
                onRestore={
                  canEdit && status !== "conflict"
                    ? () => saver.restore(oldVersion)
                    : undefined
                }
                onClose={() => setOldVersion(null)}
                onReady={setEditor}
              />
            ) : (
              <PageEditor
                content={text}
                label={name}
                onChange={canEdit ? saver.change : undefined}
                onBlur={() => void saver.flush()}
                onReady={setEditor}
                onAsk={ask}
                onAdd={canAttach ? add : undefined}
              />
            ),
          )}
          {(attachments.length > 0 || uploading.length > 0) && (
            <section
              ref={filesBox}
              aria-label={t`Attachments`}
              className="mt-8 border-t border-light-300 pt-4 dark:border-dark-300"
            >
              <h2 className="mb-1 text-sm font-semibold text-neutral-900 dark:text-dark-1000">
                {t`Attachments`}
              </h2>
              {otherFiles.length + uploading.length > 0 && (
                <AttachmentThumbnails
                  attachments={otherFiles}
                  uploading={uploading}
                  opensPdfs
                  onDelete={deleteFile}
                />
              )}
              {shownFiles.length > 0 && (
                <details className="group/shown mt-1 text-xs text-light-900 dark:text-dark-900">
                  <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded py-1 outline-hidden hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-light-700 dark:hover:text-dark-1000 dark:focus-visible:ring-dark-700 [&::-webkit-details-marker]:hidden">
                    <HiChevronRight
                      aria-hidden="true"
                      className="h-3.5 w-3.5 transition-transform group-open/shown:rotate-90"
                    />
                    {plural(shownFiles.length, {
                      one: "# file shown on the page above",
                      other: "# files shown on the page above",
                    })}
                  </summary>
                  <AttachmentThumbnails
                    attachments={shownFiles}
                    opensPdfs
                    onDelete={deleteFile}
                  />
                </details>
              )}
            </section>
          )}
        </PageText>
        {panel && (
          <aside
            aria-label={panelName(panel)}
            className="flex w-[22rem] shrink-0 flex-col border-l border-light-300 bg-light-50 @max-[800px]/page:absolute @max-[800px]/page:inset-0 @max-[800px]/page:z-20 @max-[800px]/page:w-full @max-[800px]/page:border-l-0 dark:border-dark-300 dark:bg-dark-100"
          >
            <div className="flex h-11 shrink-0 items-center justify-between pr-2 pl-5">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-dark-1000">
                {panelName(panel)}
              </h2>
              <button
                type="button"
                aria-label={t`Close`}
                onClick={() => setPanel(null)}
                className={barButtonClass}
              >
                <HiXMark className="h-4 w-4" />
              </button>
            </div>
            {panel === "comments" ? (
              <PageComments pagePublicId={page.publicId} board={board} />
            ) : panel === "questions" ? (
              <QuestionsPanel idsInText={idsInText} onOpen={showQuestion} />
            ) : (
              <History
                pagePublicId={page.publicId}
                isNewestHere={status !== "conflict"}
                openVersion={oldVersion}
                onChoose={chooseVersion}
              />
            )}
          </aside>
        )}
      </div>
      <Modal
        modalSize="md"
        positionFromTop="sm"
        closeOnClickOutside={false}
        isVisible={isOpen && modalContentType === ASK_MODAL}
      >
        <QuestionForm
          pagePublicId={page.publicId}
          board={board}
          question={questions?.find(({ publicId }) => publicId === entityId)}
          onAsked={(publicId) => editor && insertQuestion(editor, publicId)}
        />
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === DELETE_FILE_MODAL}
      >
        <DeletePageAttachment
          pagePublicId={page.publicId}
          attachmentPublicId={entityId}
          name={entityLabel}
        />
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === DELETE_NOTE_MODAL}
      >
        <DeleteAgentNote
          pagePublicId={page.publicId}
          notePublicId={entityId}
          writtenBy={entityLabel}
        />
      </Modal>
      <Modal
        modalSize="md"
        positionFromTop="sm"
        closeOnClickOutside={false}
        isVisible={isOpen && modalContentType === WIDGET_MODAL}
      >
        {widget && (
          <WidgetForm
            {...widget}
            workspacePublicId={board.workspace.publicId}
          />
        )}
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === STOP_UPKEEP_MODAL}
      >
        <StopUpkeep
          pagePublicId={page.publicId}
          agentName={page.upkeep?.agent?.name}
        />
      </Modal>
      {isOver && <FileDropOverlay />}
      <input
        ref={mediaInput}
        type="file"
        multiple
        hidden
        accept="image/*,video/*,audio/*,.html"
        onChange={(event) => {
          void addMedia(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          attach(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
    </div>
  );
}

export function PageTitle({ children }: { children: React.ReactNode }) {
  return (
    <h1 className="text-2xl font-bold tracking-tight break-words text-neutral-900 dark:text-dark-1000">
      {children}
    </h1>
  );
}

/** The part of a page that scrolls. */
export function PageText({
  isNarrow,
  children,
}: {
  isNarrow: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-5 pb-10 md:px-8">
      <div className={isNarrow ? "mx-auto max-w-[975px]" : undefined}>
        {children}
      </div>
    </div>
  );
}

/**
 * The sheet a page is on, over whatever the board is drawn on. It is as wide as
 * the row of lists.
 */
export function PageSheet({
  isBesideCard,
  children,
}: {
  /** Ends before the open card, as far from it as from the other side. */
  isBesideCard?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={twMerge(
        "z-0 flex min-h-0 flex-1 px-[10px] pb-[calc(10px+env(safe-area-inset-bottom))] md:px-8 md:pb-4",
        // The width of CardPanel, and the margin.
        isBesideCard && "md:pr-[calc(clamp(480px,46%,760px)+2rem)]",
      )}
    >
      <div className="@container/page flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-light-300 bg-light-50 dark:border-dark-300 dark:bg-dark-100">
        {children}
      </div>
    </div>
  );
}

export const PageSkeleton = () => (
  <>
    <div className="h-11 shrink-0 border-b border-light-300 dark:border-dark-300" />
    <div className="animate-pulse space-y-4 px-4 pt-5 md:px-8">
      <div className="h-7 w-48 rounded bg-light-300 dark:bg-dark-300" />
      <div className="h-4 w-full max-w-3xl rounded bg-light-200 dark:bg-dark-200" />
      <div className="h-4 w-2/3 max-w-xl rounded bg-light-200 dark:bg-dark-200" />
    </div>
  </>
);

interface PageViewProps {
  tab: BoardTab;
  actions: PageActions;
  board: {
    publicId: string;
    visibility: string;
    workspace: { publicId: string };
  };
  /** The page's text. */
  canEdit: boolean;
  /** Its tab: the name, width and who sees it. */
  canEditBoard: boolean;
  isTemplate: boolean;
}

/** Fork addition. One page: read it, write on it, look back. */
export default function PageView(props: PageViewProps) {
  const { openModal } = useModal();
  const { data: page, error } = useGetPage(props.tab.publicId, {
    query: { select: (res) => res.data, retry: false },
  });

  return (
    <PageSheet>
      {page ? (
        <QuestionsProvider
          key={page.publicId}
          pagePublicId={page.publicId}
          board={props.board}
          onEdit={props.canEdit ? (id) => openModal(ASK_MODAL, id) : undefined}
        >
          <LoadedPage page={page} {...props} />
        </QuestionsProvider>
      ) : error ? (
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
}
