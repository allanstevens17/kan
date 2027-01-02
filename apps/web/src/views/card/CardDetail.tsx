import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { t } from "@lingui/core/macro";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  HiLink,
  HiMiniArrowsPointingIn,
  HiMiniArrowsPointingOut,
  HiPlus,
  HiXMark,
} from "react-icons/hi2";
import { IoChevronForwardSharp } from "react-icons/io5";
import { twMerge } from "tailwind-merge";

import { useGetBoardAgents, useGetCard } from "@kan/api-client/hooks";
import { authClient } from "@kan/auth/client";

import type { CardDetail as CardData } from "~/utils/cardCache";
import Button from "~/components/Button";
import DoneCheck from "~/components/DoneCheck";
import Editor from "~/components/Editor";
import FileDropOverlay from "~/components/FileDropOverlay";
import GitHubFilePicker from "~/components/GitHubFilePicker";
import Modal from "~/components/modal";
import {
  setActivitySortOrder,
  useActivitySortOrder,
} from "~/hooks/useActivitySortOrder";
import { useCardArchive } from "~/hooks/useCardArchive";
import { useFileDrop } from "~/hooks/useFileDrop";
import { useLocalisation } from "~/hooks/useLocalisation";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { actorName } from "~/utils/agents";
import { formatDueDate } from "~/utils/dueDate";
import ActivityList from "./components/ActivityList";
import { ActivitySortOrderToggle } from "./components/ActivitySortOrderToggle";
import { getCardAgentOptions } from "./components/agentOptions";
import { AttachmentThumbnails } from "./components/AttachmentThumbnails";
import CardProperties from "./components/CardProperties";
import Checklists from "./components/Checklists";
import { DeleteChecklistConfirmation } from "./components/DeleteChecklistConfirmation";
import { DeleteCommentConfirmation } from "./components/DeleteCommentConfirmation";
import Dropdown, { useCopyCardLink } from "./components/Dropdown";
import GitHubFiles, {
  useAddFileToCard,
  useCardGitHubFiles,
} from "./components/GitHubFiles";
import {
  getCardMemberOptions,
  getMentionableMembers,
  useBoardAssignableMembers,
} from "./components/memberOptions";
import { NewChecklistForm } from "./components/NewChecklistForm";
import NewCommentForm from "./components/NewCommentForm";
import { cardTextClass } from "./components/styles";
import { useCardFields } from "./useCardFields";
import { useCardUploads } from "./useCardUploads";
import { useDeleteCardAttachment } from "./useDeleteCardAttachment";

/** From this wide, the comments get a column of their own. */
const WIDE_PX = 900;

const headerButtonClass =
  "flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-light-900 hover:bg-light-200 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-light-700 dark:text-dark-900 dark:hover:bg-dark-200 dark:focus-visible:ring-dark-700";

function Section({
  title,
  onAdd,
  addLabel,
  children,
}: {
  title: string;
  onAdd?: () => void;
  addLabel?: string;
  children?: ReactNode;
}) {
  return (
    <section>
      <div className="mb-1 flex h-7 items-center gap-1">
        <h2 className="text-[15px] font-semibold text-light-1000 dark:text-dark-1000">
          {title}
        </h2>
        {onAdd && (
          <button
            type="button"
            onClick={onAdd}
            aria-label={addLabel}
            title={addLabel}
            className={headerButtonClass}
          >
            <HiPlus className="h-4 w-4" />
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

/** The title, which saves when left. Enter leaves it. */
function TitleField({
  title,
  canEdit,
  onSave,
}: {
  title: string;
  canEdit: boolean;
  onSave: (title: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // Null unless it is being changed, so other people's changes come through.
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? title;

  const save = (next: string | null) => {
    const trimmed = next?.replace(/\s+/g, " ").trim();
    if (trimmed && trimmed !== title) onSave(trimmed);
  };

  // The browser's Back takes it away without it losing focus first.
  const latest = useRef({ draft, save });
  useEffect(() => {
    latest.current = { draft, save };
  });
  useEffect(() => () => latest.current.save(latest.current.draft), []);

  // As tall as its text, whichever way that wraps.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const fit = () => {
      element.style.height = "auto";
      element.style.height = `${element.scrollHeight}px`;
    };
    fit();
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      fit();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      readOnly={!canEdit}
      aria-label={t`Card title`}
      maxLength={2000}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        save(draft);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
      className={twMerge(
        "-mx-2 block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-md border border-transparent bg-transparent px-2 py-0.5 text-[22px] leading-[30px] font-bold tracking-tight wrap-anywhere text-light-1000 focus:ring-0 dark:text-dark-1000",
        canEdit
          ? "hover:border-light-600 focus:border-light-800 dark:hover:border-dark-600 dark:focus:border-dark-800"
          : "cursor-default focus:border-transparent",
      )}
    />
  );
}

/** The description, which saves when left. */
function DescriptionField({
  description,
  canEdit,
  members,
  onSave,
}: {
  description: string;
  canEdit: boolean;
  members: ReturnType<typeof getMentionableMembers>;
  onSave: (description: string) => void;
}) {
  const draft = useRef<string | null>(null);

  const save = () => {
    if (draft.current !== null && draft.current !== description)
      onSave(draft.current);
    draft.current = null;
  };

  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  useEffect(() => () => latest.current(), []);

  return (
    <div
      className={twMerge(
        cardTextClass,
        "-mx-2 rounded-md border border-transparent px-2 py-1",
        canEdit &&
          "min-h-16 focus-within:border-light-800 hover:border-light-600 dark:focus-within:border-dark-800 dark:hover:border-dark-600",
      )}
    >
      <Editor
        content={description}
        onChange={canEdit ? (value) => (draft.current = value) : undefined}
        onBlur={canEdit ? save : undefined}
        workspaceMembers={members}
        readOnly={!canEdit}
      />
    </div>
  );
}

function Skeleton() {
  const bar = "animate-pulse rounded bg-light-300 dark:bg-dark-300";
  return (
    <div className="flex flex-col gap-4 px-5 py-6" aria-hidden>
      <div className={twMerge(bar, "h-5 w-3/5")} />
      <div className={twMerge(bar, "mt-2 h-3 w-2/5")} />
      <div className={twMerge(bar, "h-3 w-1/3")} />
      <div className={twMerge(bar, "h-3 w-2/5")} />
      <div className={twMerge(bar, "mt-4 h-3 w-4/5")} />
      <div className={twMerge(bar, "h-3 w-1/2")} />
    </div>
  );
}

const ticketNumberOf = (card: CardData) => {
  const { cardPrefix } = card.list.board.workspace;
  return card.cardNumber != null && cardPrefix
    ? `${cardPrefix}-${card.cardNumber}`
    : null;
};

/**
 * One card, in a panel beside its board or on a page of its own. Give it the
 * card's ID as its key: what is being typed belongs to one card.
 */
export default function CardDetail({
  cardPublicId,
  variant,
  isTemplate = false,
  breadcrumbs = [],
  resizeHref,
  onClose,
}: {
  cardPublicId: string;
  variant: "panel" | "page";
  isTemplate?: boolean;
  /** Where the card is, on a page that doesn't show its board. */
  breadcrumbs?: { label: string; href: string }[];
  /** The same card on a page of its own, or back beside its board. */
  resizeHref: string;
  onClose: () => void;
}) {
  const { data: session } = authClient.useSession();
  const { canEditCard, canDeleteCard, canManageWorkspace } = usePermissions();
  const { dateLocale } = useLocalisation();
  const activitySortOrder = useActivitySortOrder();
  const { unarchive } = useCardArchive();
  const {
    openModal,
    modalContentType,
    entityId,
    isOpen,
    modalStates,
    clearModalState,
  } = useModal();
  const fields = useCardFields(cardPublicId);
  const { upload, uploading } = useCardUploads(cardPublicId);
  const deleteAttachment = useDeleteCardAttachment(cardPublicId);

  const { data: card, isLoading } = useGetCard(cardPublicId, {
    query: {
      enabled: cardPublicId.length >= 12,
      select: (res) => res.data,
    },
  });

  const board = card?.list.board;
  const isCreator = !!card?.createdBy && session?.user.id === card.createdBy;
  const canEdit = canEditCard || isCreator;
  const canAttach = !!card && canEdit && !isTemplate;
  const gitHubFiles = useCardGitHubFiles(
    cardPublicId,
    !!session && !isTemplate,
  );
  const addGitHubFile = useAddFileToCard(cardPublicId);
  const canAddGitHubFile = canAttach && canManageWorkspace;

  const boardMembers = useBoardAssignableMembers(board);
  const { data: boardAgents } = useGetBoardAgents(board?.publicId ?? "", {
    query: {
      enabled: !!board && !isTemplate && !!session,
      select: (res) => res.data.results,
    },
  });
  const mentionable = getMentionableMembers(boardMembers ?? []);

  // Those on the card come with it, so they show before the board's have
  // loaded, and stay if they can no longer be given cards here.
  const cardMembers = card?.members ?? [];
  const boardMemberIds = boardMembers?.map(({ publicId }) => publicId) ?? [];
  const members = getCardMemberOptions(
    [
      ...(boardMembers ?? []),
      ...cardMembers
        .filter(({ publicId }) => !boardMemberIds.includes(publicId))
        .map((member) => ({
          ...member,
          user: member.user && { ...member.user, image: null },
        })),
    ],
    cardMembers.map(({ publicId }) => publicId),
  );
  const cardAgents = card?.agents ?? [];
  const cardAgentIds = cardAgents.map(({ publicId }) => publicId);
  const agents = getCardAgentOptions(
    [
      ...cardAgents,
      ...(boardAgents ?? []).filter(
        ({ publicId }) => !cardAgentIds.includes(publicId),
      ),
    ],
    cardAgentIds,
  );

  const copyLink = useCopyCardLink(
    isTemplate && board
      ? `/templates/${board.publicId}/cards/${cardPublicId}`
      : `/cards/${cardPublicId}`,
  );

  const [activeChecklistForm, setActiveChecklistForm] = useState<string | null>(
    null,
  );
  const [recentCommentPublicIds, setRecentCommentPublicIds] = useState<
    string[]
  >([]);
  const [showsAllActivity, setShowsAllActivity] = useState(false);

  // A label made from this card's menu is added to it.
  const awaitsLabel = useRef(false);
  const { setLabel } = fields;
  useEffect(() => {
    const labelPublicId = modalStates.NEW_LABEL_CREATED as string | undefined;
    if (labelPublicId && awaitsLabel.current) {
      setLabel.mutate({ publicId: labelPublicId, on: true });
      clearModalState("NEW_LABEL_CREATED");
    }
    if (!isOpen) awaitsLabel.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalStates.NEW_LABEL_CREATED, isOpen]);

  const createdChecklistId = (
    modalStates.ADD_CHECKLIST as { createdChecklistId?: string } | undefined
  )?.createdChecklistId;
  useEffect(() => {
    if (!createdChecklistId) return;
    clearModalState("ADD_CHECKLIST");
    // The dialog gives the focus back as it goes, which would close the field
    // for the first item again.
    setTimeout(() => setActiveChecklistForm(createdChecklistId), 250);
  }, [createdChecklistId, clearModalState]);

  // Wide enough for two columns?
  const rootRef = useRef<HTMLDivElement>(null);
  const [isWide, setIsWide] = useState(false);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => setIsWide(root.clientWidth >= WIDE_PX);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  // The header takes over the title once it has scrolled away.
  const [isTitleAway, setIsTitleAway] = useState(false);
  const watchTitle = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) =>
        setIsTitleAway(
          !!entry &&
            !entry.isIntersecting &&
            entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0),
        ),
      { root: element.closest("[data-card-scroll]") },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const { isOver, dropProps } = useFileDrop(
    (files) => void upload(files),
    canAttach,
  );

  // Off for lists that hold information instead of tasks.
  const showsDone = !!card?.list.showDone;
  const isDone = showsDone && !!card.completedAt;
  const toggleDone =
    showsDone && canEdit && !isTemplate
      ? () => fields.update.mutate({ completed: !isDone })
      : undefined;
  const doneOn = card?.completedAt
    ? formatDueDate(new Date(card.completedAt), dateLocale)
    : null;
  const doneBy =
    card?.completedBy?.name &&
    actorName(card.completedBy.name, card.completedBy.agent);
  const doneTitle = doneOn
    ? doneBy
      ? t`Done ${doneOn} by ${doneBy}`
      : t`Done ${doneOn}`
    : undefined;
  const doneCheck = (size: "sm" | "md", className?: string) => (
    <DoneCheck
      isDone={isDone}
      onToggle={toggleDone}
      size={size}
      title={doneTitle}
      className={className}
    />
  );

  const ticketNumber = card ? ticketNumberOf(card) : null;
  const isPanel = variant === "panel";

  const activityTabs = (
    <header className="flex items-center justify-between gap-2 border-b border-light-300 dark:border-dark-300">
      {isTemplate ? (
        <h2 className="py-2 text-[13px] font-medium text-light-1000 dark:text-dark-1000">
          {t`Activity`}
        </h2>
      ) : (
        <div role="tablist" className="flex gap-4">
          {[
            { label: t`Comments`, isAll: false },
            { label: t`All activity`, isAll: true },
          ].map(({ label, isAll }) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={showsAllActivity === isAll}
              onClick={() => setShowsAllActivity(isAll)}
              className="-mb-px border-b-2 border-transparent py-2 text-[13px] font-medium text-light-900 hover:text-light-1000 aria-selected:border-light-1000 aria-selected:text-light-1000 dark:text-dark-900 dark:hover:text-dark-1000 dark:aria-selected:border-dark-1000 dark:aria-selected:text-dark-1000"
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <ActivitySortOrderToggle
        order={activitySortOrder}
        onChange={setActivitySortOrder}
      />
    </header>
  );
  const activity = (
    <ActivityList
      cardPublicId={cardPublicId}
      isLoading={!card}
      order={activitySortOrder}
      recentCommentPublicIds={recentCommentPublicIds}
      onlyComments={!isTemplate && !showsAllActivity}
    />
  );
  const composer = card && !isTemplate && (
    <NewCommentForm
      cardPublicId={cardPublicId}
      workspaceMembers={mentionable}
      onCommentCreated={(publicId) =>
        setRecentCommentPublicIds((current) => [...current, publicId])
      }
    />
  );

  const ResizeIcon = isPanel ? HiMiniArrowsPointingOut : HiMiniArrowsPointingIn;
  const resizeLabel = isPanel ? t`Open as a full page` : t`Open beside board`;

  return (
    <div
      ref={rootRef}
      {...dropProps}
      className="relative flex h-full min-h-0 w-full flex-col bg-light-50 dark:bg-dark-50"
    >
      <div className="z-10 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-light-300 pr-3 pl-5 dark:border-dark-300">
        <div className="flex min-w-0 items-center gap-2 text-[13px]">
          {card && isTitleAway ? (
            <>
              {doneCheck("sm")}
              <span className="truncate font-semibold text-light-1000 dark:text-dark-1000">
                {card.title}
              </span>
            </>
          ) : (
            card && (
              <>
                {breadcrumbs.map(({ label, href }) => (
                  <span
                    key={href}
                    className="flex min-w-0 items-center gap-2 text-light-900 dark:text-dark-900"
                  >
                    <Link
                      href={href}
                      className="truncate hover:text-light-1000 dark:hover:text-dark-1000"
                    >
                      {label}
                    </Link>
                    <IoChevronForwardSharp className="h-[10px] w-[10px] shrink-0" />
                  </span>
                ))}
                <span className="shrink-0 text-light-900 dark:text-dark-900">
                  {ticketNumber ?? t`Card`}
                </span>
              </>
            )
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {card && (
            <button
              type="button"
              onClick={copyLink}
              aria-label={t`Copy card link`}
              title={t`Copy card link`}
              className={headerButtonClass}
            >
              <HiLink className="h-4 w-4" />
            </button>
          )}
          {card && (
            <Dropdown
              cardPublicId={cardPublicId}
              isTemplate={isTemplate}
              cardCreatedBy={card.createdBy}
              ticketNumber={ticketNumber}
              listPublicId={card.list.publicId}
              isArchived={!!card.archivedAt}
              hasCover={!!card.cover}
              onAddCover={
                canAttach ? () => coverInputRef.current?.click() : undefined
              }
              onAddGitHubFile={
                canAddGitHubFile
                  ? () => openModal("ADD_GITHUB_CARD_FILE")
                  : undefined
              }
              onRemoveCover={
                canAttach
                  ? () =>
                      fields.update.mutate({ coverAttachmentPublicId: null })
                  : undefined
              }
            />
          )}
          <Link
            href={resizeHref}
            aria-label={resizeLabel}
            title={resizeLabel}
            // On a phone the panel fills the screen already.
            className={twMerge(headerButtonClass, "hidden md:flex")}
          >
            <ResizeIcon className="h-4 w-4" />
          </Link>
          <button
            type="button"
            onClick={onClose}
            aria-label={t`Close`}
            title={t`Close`}
            className={headerButtonClass}
          >
            <HiXMark className="h-5 w-5" />
          </button>
        </div>
      </div>

      {card?.archivedAt && (
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-light-300 bg-light-200 px-5 py-2 text-[13px] text-light-1000 dark:border-dark-300 dark:bg-dark-100 dark:text-dark-1000">
          <p>{t`This card is archived.`}</p>
          {canEdit && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => unarchive.mutate({ cardPublicId })}
              isLoading={unarchive.isPending}
            >
              {t`Unarchive`}
            </Button>
          )}
        </div>
      )}

      {!card && isLoading && <Skeleton />}
      {!card && !isLoading && (
        <p className="p-5 text-[14px] text-light-900 dark:text-dark-900">
          {t`Card not found`}
        </p>
      )}

      {card && (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            <div
              data-card-scroll
              className="scrollbar-thin min-h-0 flex-1 scrollbar-thumb-light-600 overflow-y-auto overscroll-contain dark:scrollbar-thumb-dark-600"
            >
              {card.cover?.url && (
                <div className="relative h-40 w-full bg-light-300 dark:bg-dark-300">
                  <Image
                    src={card.cover.url}
                    alt=""
                    fill
                    priority
                    sizes={isPanel ? "(min-width: 768px) 46vw, 100vw" : "100vw"}
                    className="object-cover"
                  />
                </div>
              )}
              <div className="mx-auto flex w-full max-w-[760px] flex-col gap-7 px-5 pt-5 pb-8">
                <div>
                  <div ref={watchTitle} className="flex items-start gap-3">
                    {doneCheck("md", "mt-[7px]")}
                    <div className="min-w-0 flex-1">
                      <TitleField
                        title={card.title}
                        canEdit={canEdit}
                        onSave={(title) => fields.update.mutate({ title })}
                      />
                    </div>
                  </div>
                  <div className="mt-3">
                    <CardProperties
                      card={card}
                      fields={fields}
                      members={members}
                      agents={agents}
                      canEdit={canEdit}
                      isTemplate={isTemplate}
                      onCreateLabel={() => {
                        awaitsLabel.current = true;
                        openModal("NEW_LABEL");
                      }}
                    />
                  </div>
                </div>

                {(canEdit || card.description) && (
                  <Section title={t`Description`}>
                    <DescriptionField
                      description={card.description ?? ""}
                      canEdit={canEdit}
                      members={mentionable}
                      onSave={(description) =>
                        fields.update.mutate({ description })
                      }
                    />
                  </Section>
                )}

                {(canEdit || card.checklists.length > 0) && (
                  <Section
                    title={t`Checklists`}
                    addLabel={t`Add checklist`}
                    onAdd={
                      canEdit ? () => openModal("ADD_CHECKLIST") : undefined
                    }
                  >
                    <Checklists
                      checklists={card.checklists}
                      cardPublicId={cardPublicId}
                      people={
                        isTemplate
                          ? undefined
                          : {
                              members: boardMembers ?? [],
                              agents: boardAgents ?? [],
                            }
                      }
                      activeChecklistForm={activeChecklistForm}
                      setActiveChecklistForm={setActiveChecklistForm}
                      viewOnly={!canEdit}
                    />
                  </Section>
                )}

                {gitHubFiles.length > 0 && (
                  <Section
                    title={t`GitHub files`}
                    addLabel={t`Show a file from GitHub`}
                    onAdd={
                      canAddGitHubFile
                        ? () => openModal("ADD_GITHUB_CARD_FILE")
                        : undefined
                    }
                  >
                    <GitHubFiles
                      files={gitHubFiles}
                      cardPublicId={cardPublicId}
                      canEdit={canEdit}
                    />
                  </Section>
                )}

                {!isTemplate && (canEdit || card.attachments.length > 0) && (
                  <Section
                    title={t`Attachments`}
                    addLabel={t`Attach files`}
                    onAdd={
                      canAttach
                        ? () => fileInputRef.current?.click()
                        : undefined
                    }
                  >
                    <AttachmentThumbnails
                      attachments={card.attachments}
                      onDelete={
                        canDeleteCard
                          ? ({ publicId }) =>
                              deleteAttachment.mutate({
                                attachmentPublicId: publicId,
                              })
                          : undefined
                      }
                      coverPublicId={card.cover?.attachmentPublicId}
                      onSetCover={
                        canEdit
                          ? (coverAttachmentPublicId) =>
                              fields.update.mutate({ coverAttachmentPublicId })
                          : undefined
                      }
                      uploading={uploading}
                    />
                  </Section>
                )}

                {!isWide && (
                  <section>
                    {activityTabs}
                    {activity}
                  </section>
                )}
              </div>
            </div>
            {!isWide && composer}
          </div>
          {isWide && (
            <aside
              aria-label={t`Activity`}
              className="flex w-[400px] shrink-0 flex-col border-l border-light-300 dark:border-dark-300"
            >
              <div className="shrink-0 px-5 pt-1">{activityTabs}</div>
              <div className="scrollbar-thin min-h-0 flex-1 scrollbar-thumb-light-600 overflow-y-auto overscroll-contain px-5 pb-5 dark:scrollbar-thumb-dark-600">
                {activity}
              </div>
              {composer}
            </aside>
          )}
        </div>
      )}

      {isOver && <FileDropOverlay />}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          void upload(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void upload(files).then(([coverAttachmentPublicId]) => {
            if (coverAttachmentPublicId)
              fields.update.mutate({ coverAttachmentPublicId });
          });
        }}
      />

      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "DELETE_COMMENT"}
      >
        <DeleteCommentConfirmation
          cardPublicId={cardPublicId}
          commentPublicId={entityId}
        />
      </Modal>
      <Modal
        modalSize="md"
        isVisible={isOpen && modalContentType === "ADD_GITHUB_CARD_FILE"}
      >
        {board && (
          <GitHubFilePicker
            workspacePublicId={board.workspace.publicId}
            onPick={addGitHubFile}
          />
        )}
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "ADD_CHECKLIST"}
      >
        <NewChecklistForm cardPublicId={cardPublicId} />
      </Modal>
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "DELETE_CHECKLIST"}
      >
        <DeleteChecklistConfirmation
          cardPublicId={cardPublicId}
          checklistPublicId={entityId}
        />
      </Modal>
    </div>
  );
}
