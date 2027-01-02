import Link from "next/link";
import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { useEffect, useState } from "react";
import {
  HiBars3,
  HiOutlineArrowRightCircle,
  HiOutlineBookOpen,
  HiOutlineDocumentDuplicate,
  HiOutlineLink,
  HiOutlinePencil,
  HiOutlinePlusSmall,
  HiOutlineTrash,
  HiXMark,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { useGetPagePlace } from "@kan/api-client/hooks";

import type { TreePage } from "./tree";
import type { MenuEntry } from "~/components/MenuEntries";
import AddPageMenu from "~/components/AddPageMenu";
import GitHubFilePicker from "~/components/GitHubFilePicker";
import Modal from "~/components/modal";
import { NewWorkspaceForm } from "~/components/NewWorkspaceForm";
import { PageHead } from "~/components/PageHead";
import { tabName } from "~/components/TabLink";
import { useBoardEvents } from "~/hooks/useBoardEvents";
import { usePermissions } from "~/hooks/usePermissions";
import { useModal } from "~/providers/modal";
import { useWorkspace } from "~/providers/workspace";
import { getApiErrorStatus } from "~/utils/apiError";
import { formatToArray } from "~/utils/helpers";
import { PAGES_URL, pageUrl } from "~/utils/pageUrl";
import FileView from "~/views/board/components/FileView";
import PageView, {
  barButtonClass,
  PageSheet,
  PageSkeleton,
} from "~/views/board/components/PageView";
import PageTree from "./components/PageTree";
import PlacePicker from "./components/PlacePicker";
import { pathTo } from "./tree";
import { useFolded, usePagesArea } from "./usePagesArea";
import { MOVE_PAGE, useTreeActions } from "./useTreeActions";

const ADD_FILE = "ADD_GITHUB_PAGE";

const messageClass = "p-8 text-sm text-light-950 dark:text-dark-950";

/**
 * Fork addition. A workspace's pages, as one tree: what people look up, for
 * everyone in the workspace. Without a page in the address, it opens the first.
 */
export default function PagesView() {
  const router = useRouter();
  const { workspace, selectWorkspaceById } = useWorkspace();
  const { openModal, isOpen, modalContentType, entityId } = useModal();
  const { canEditBoard, canEditCard, canManageWorkspace } = usePermissions();
  const { data: area, error } = usePagesArea(workspace.publicId);
  const pages = area?.results;
  const boardPublicId = area?.boardPublicId;
  useBoardEvents(boardPublicId);

  const [askedId] = formatToArray(router.query.pageId);
  const page = askedId
    ? pages?.find(({ publicId }) => publicId === askedId)
    : pages?.[0];
  const openPageId = page?.publicId;

  // In another workspace, or still on a board.
  const { data: place, isError: isNowhere } = useGetPagePlace(askedId ?? "", {
    query: {
      enabled: !!askedId && !page && (!!pages || !!error),
      retry: false,
      select: (res) => res.data,
    },
  });
  useEffect(() => {
    if (!place || page) return;
    if (place.isInPages) selectWorkspaceById(place.workspacePublicId);
    else void router.replace(pageUrl(place, window.location.hash));
  }, [place, page, router, selectWorkspaceById]);

  const actions = useTreeActions({
    workspacePublicId: workspace.publicId,
    boardPublicId: boardPublicId ?? "",
    pages: pages ?? [],
    openPageId,
  });
  const { isFolded, setFolded } = useFolded(workspace.publicId);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [isTreeOpen, setIsTreeOpen] = useState(false);

  const path = pathTo(pages ?? [], openPageId ?? null);
  const above = path.slice(0, -1).map(({ publicId }) => publicId);
  // The open page is always in sight, until someone folds it away.
  useEffect(() => {
    setFolded(above, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [above.join()]);

  const addPage = (parentPublicId: string | null) => {
    if (parentPublicId) setFolded([parentPublicId], false);
    actions.addPage(parentPublicId, setRenaming);
  };
  const addFile = canManageWorkspace
    ? (parentPublicId: string | null) =>
        openModal(ADD_FILE, parentPublicId ?? "")
    : undefined;

  const menuOf = (page: TreePage): MenuEntry[][] => [
    [
      {
        label: t`Rename`,
        icon: <HiOutlinePencil />,
        action: () => setRenaming(page.publicId),
      },
      ...(page.type === "page"
        ? [
            {
              label: t`Make a copy`,
              icon: <HiOutlineDocumentDuplicate />,
              action: () => void actions.duplicate(page),
            },
          ]
        : []),
      {
        label: t`Copy link`,
        icon: <HiOutlineLink />,
        action: () => void actions.copyLink(page),
      },
      {
        label: t`Move to...`,
        icon: <HiOutlineArrowRightCircle />,
        action: () => openModal(MOVE_PAGE, page.publicId),
      },
    ],
    [
      {
        label: t`Remove`,
        icon: <HiOutlineTrash />,
        isDanger: true,
        action: () => actions.remove(page),
      },
    ],
  ];

  const moving = pages?.find(({ publicId }) => publicId === entityId);
  const movingName = moving ? tabName(moving) : "";
  const addButton = (className?: string, children?: React.ReactNode) => (
    <AddPageMenu
      label={t`Add a page`}
      className={className}
      onAddPage={() => addPage(null)}
      onAddFile={addFile && (() => addFile(null))}
    >
      {children ?? (
        <HiOutlinePlusSmall className="h-5 w-5" aria-hidden="true" />
      )}
    </AddPageMenu>
  );

  const tree = (
    <nav aria-label={t`Pages`} className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-1 pr-2 pl-4">
        <h2 className="flex-1 truncate text-sm font-semibold text-neutral-900 dark:text-dark-1000">
          {t`Pages`}
        </h2>
        {canEditBoard && pages && addButton(barButtonClass)}
        <button
          type="button"
          aria-label={t`Close`}
          onClick={() => setIsTreeOpen(false)}
          className={twMerge(barButtonClass, "md:hidden")}
        >
          <HiXMark className="h-5 w-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
        {!pages && !error && (
          <div className="animate-pulse space-y-3 px-3 pt-2">
            {["w-32", "w-40", "w-28"].map((width) => (
              <div
                key={width}
                className={`h-4 rounded bg-light-300 dark:bg-dark-300 ${width}`}
              />
            ))}
          </div>
        )}
        <PageTree
          pages={pages ?? []}
          openPageId={openPageId}
          isFolded={isFolded}
          onFold={(publicId, isOn) => setFolded([publicId], isOn)}
          renaming={renaming}
          onRename={(page, name) => {
            setRenaming(null);
            const next = name?.trim();
            if (next && next !== page.name) actions.rename(page, next);
          }}
          onChoose={() => setIsTreeOpen(false)}
          onMove={(page, place) => {
            if (place.parentPublicId) setFolded([place.parentPublicId], false);
            actions.place(page, place);
          }}
          edit={
            canEditBoard
              ? (page) => ({
                  menu: menuOf(page),
                  onAddPage: () => addPage(page.publicId),
                  onAddFile: addFile && (() => addFile(page.publicId)),
                })
              : undefined
          }
        />
      </div>
      {canEditBoard && (
        <Link
          href={`${PAGES_URL}/removed`}
          className="flex h-10 shrink-0 items-center gap-2 border-t border-light-300 px-4 text-xs text-light-900 hover:text-light-1000 dark:border-dark-300 dark:text-dark-900 dark:hover:text-dark-1000"
        >
          <HiOutlineTrash className="h-3.5 w-3.5" aria-hidden="true" />
          {t`Removed pages`}
        </Link>
      )}
    </nav>
  );

  const message = (text: string) => (
    <PageSheet>
      <p className={messageClass}>{text}</p>
    </PageSheet>
  );

  const content = () => {
    if (page && boardPublicId)
      return page.type === "file" ? (
        <FileView
          key={page.publicId}
          tab={page}
          actions={actions}
          canEditBoard={canEditBoard}
        />
      ) : (
        <PageView
          tab={page}
          actions={actions}
          board={{
            publicId: boardPublicId,
            visibility: "private",
            workspace: { publicId: workspace.publicId },
          }}
          canEdit={canEditCard}
          canEditBoard={canEditBoard}
          isTemplate={false}
        />
      );
    if (askedId && isNowhere)
      return message(
        t`This page isn't here. It may have been removed, or you may not be able to open it.`,
      );
    if (error)
      return message(
        getApiErrorStatus(error) === 403
          ? t`You can't open the pages of this workspace.`
          : t`Unable to load the pages. Please try again.`,
      );
    if (pages && !askedId)
      return (
        <PageSheet>
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
            <HiOutlineBookOpen className="h-8 w-8 text-light-800 dark:text-dark-800" />
            <p className="mt-3 text-sm font-semibold text-neutral-900 dark:text-dark-1000">
              {t`No pages yet`}
            </p>
            <p className="mt-1 mb-5 max-w-sm text-[13px] text-light-900 dark:text-dark-900">
              {t`What people look up goes here: prices, contacts, how something is done. Everyone in this workspace can read it.`}
            </p>
            {canEditBoard &&
              addButton(
                "rounded-md bg-light-1000 px-3 py-2 text-sm font-semibold text-light-50 dark:bg-dark-1000 dark:text-dark-50",
                t`Add a page`,
              )}
          </div>
        </PageSheet>
      );
    return (
      <PageSheet>
        <PageSkeleton />
      </PageSheet>
    );
  };

  return (
    <>
      <PageHead
        title={`${page ? tabName(page) : t`Pages`} | ${workspace.name}`}
      />
      <div className="relative flex h-full overflow-hidden">
        <div
          className={twMerge(
            "hidden w-64 shrink-0 flex-col border-r border-light-300 lg:w-72 dark:border-dark-300",
            "md:flex",
            isTreeOpen &&
              "max-md:absolute max-md:inset-0 max-md:z-30 max-md:flex max-md:w-full max-md:bg-light-50 max-md:dark:bg-dark-50",
          )}
        >
          {tree}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center gap-1 px-2.5 md:px-8">
            <button
              type="button"
              aria-expanded={isTreeOpen}
              onClick={() => setIsTreeOpen(true)}
              className={twMerge(barButtonClass, "-ml-1 md:hidden")}
            >
              <HiBars3 className="h-4 w-4" aria-hidden="true" />
              {t`Pages`}
            </button>
            <nav
              aria-label={t`Where this page is`}
              className="min-w-0 flex-1 truncate text-[13px] text-light-900 max-md:pl-1 dark:text-dark-900"
            >
              {path.map((page, index) => (
                <span key={page.publicId}>
                  {index > 0 && (
                    <span aria-hidden="true" className="px-1.5">
                      /
                    </span>
                  )}
                  {page.publicId === openPageId ? (
                    <span
                      aria-current="page"
                      className="text-light-1000 dark:text-dark-1000"
                    >
                      {tabName(page)}
                    </span>
                  ) : (
                    <Link
                      href={`${PAGES_URL}/${page.publicId}`}
                      className="hover:text-light-1000 hover:underline dark:hover:text-dark-1000"
                    >
                      {tabName(page)}
                    </Link>
                  )}
                </span>
              ))}
            </nav>
          </div>
          {content()}
        </div>
      </div>

      <Modal
        modalSize="md"
        isVisible={isOpen && modalContentType === MOVE_PAGE && !!moving}
      >
        {moving && (
          <PlacePicker
            title={t`Move "${movingName}"`}
            pages={pages ?? []}
            movingId={moving.publicId}
            current={moving.parentPublicId}
            onMove={(parentPublicId) => {
              if (parentPublicId === moving.parentPublicId) return;
              if (parentPublicId) setFolded([parentPublicId], false);
              actions.place(moving, { parentPublicId });
            }}
          />
        )}
      </Modal>
      {canManageWorkspace && (
        <Modal
          modalSize="md"
          isVisible={isOpen && modalContentType === ADD_FILE}
        >
          <GitHubFilePicker
            workspacePublicId={workspace.publicId}
            isForPages
            onPick={(url) => actions.addFile(entityId || null, url)}
          />
        </Modal>
      )}
      <Modal
        modalSize="sm"
        isVisible={isOpen && modalContentType === "NEW_WORKSPACE"}
      >
        <NewWorkspaceForm />
      </Modal>
    </>
  );
}
