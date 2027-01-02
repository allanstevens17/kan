import Link from "next/link";
import { useRouter } from "next/router";
import { t } from "@lingui/core/macro";
import { keepPreviousData } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { HiLink, HiOutlineLockClosed } from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import { useGetPublicBoardBySlug } from "@kan/api-client/hooks";

import Button from "~/components/Button";
import Modal from "~/components/modal";
import PageEditor from "~/components/PageEditor";
import { PageHead } from "~/components/PageHead";
import PatternedBackground from "~/components/PatternedBackground";
import Popup from "~/components/Popup";
import TabLink, { tabClass, tabLabel } from "~/components/TabLink";
import TabRow from "~/components/TabRow";
import ThemeToggle from "~/components/ThemeToggle";
import { useDragToScroll } from "~/hooks/useDragToScroll";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { backgroundStyle, photoWidthFor } from "~/utils/boardBackground";
import { formatToArray } from "~/utils/helpers";
import { listColumnClass } from "~/utils/listColours";
import { tabUrl } from "~/views/board/boardTabs";
import BoardHeader, {
  headerBadgeClass,
} from "~/views/board/components/BoardHeader";
import Card from "~/views/board/components/Card";
import Filters from "~/views/board/components/Filters";
import {
  PageSheet,
  PageText,
  PageTitle,
} from "~/views/board/components/PageView";
import { CardModal } from "./CardModal";

export default function PublicBoardView() {
  const router = useRouter();
  const { showPopup } = usePopup();
  const [isRouteLoaded, setIsRouteLoaded] = useState(false);
  const { openModal } = useModal();

  const { ref: scrollRef, onMouseDown } = useDragToScroll({
    enabled: true,
    direction: "horizontal",
  });

  const boardSlug = Array.isArray(router.query.boardSlug)
    ? router.query.boardSlug[0]
    : router.query.boardSlug;

  const workspaceSlug = Array.isArray(router.query.workspaceSlug)
    ? router.query.workspaceSlug[0]
    : router.query.workspaceSlug;

  const dueDateFilters = formatToArray(router.query.dueDate) as (
    | "overdue"
    | "today"
    | "tomorrow"
    | "next-week"
    | "next-month"
    | "no-due-date"
  )[];

  const { data, isLoading } = useGetPublicBoardBySlug(
    workspaceSlug ?? "",
    boardSlug ?? "",
    {
      members: formatToArray(router.query.members),
      labels: formatToArray(router.query.labels),
      lists: formatToArray(router.query.lists),
      ...(dueDateFilters.length > 0 && { dueDateFilters }),
    },
    {
      query: {
        enabled: router.isReady && !!boardSlug,
        placeholderData: keepPreviousData,
        // An unknown or private board is a 404; show "not found" straight away.
        retry: false,
        select: (res) => res.data,
      },
    },
  );

  // Fork addition: the pages visitors may read, next to the board itself.
  const tabs = useMemo(
    () => [
      { publicId: "board", type: "board" as const, name: null },
      ...(data?.pages ?? []).map(({ publicId, name, shortName }) => ({
        publicId,
        type: "page" as const,
        name,
        shortName,
      })),
    ],
    [data?.pages],
  );
  const openPage = data?.pages.find(
    ({ publicId }) => publicId === router.query.view,
  );

  const background = data?.background ?? null;
  const shellStyle = useMemo(
    () =>
      background
        ? backgroundStyle(
            background,
            photoWidthFor(window.innerWidth, window.devicePixelRatio),
          )
        : undefined,
    [background],
  );

  const labelsById = useMemo(
    () => new Map(data?.labels.map((label) => [label.publicId, label])),
    [data?.labels],
  );

  const handleCopyBoardLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showPopup({
        header: t`Link copied`,
        icon: "success",
        message: t`Board URL copied to clipboard`,
      });
    } catch (error) {
      console.error(error);
      showPopup({
        header: t`Unable to copy link`,
        icon: "error",
        message: t`Please try again.`,
      });
    }
  };

  const pathWithoutQuery = router.asPath.split("?")[0];
  const splitPath = pathWithoutQuery?.split("/") ?? [];
  const cardPublicId = splitPath.length > 3 ? splitPath[3] : null;

  useEffect(() => {
    if (!isRouteLoaded && router.isReady) {
      setIsRouteLoaded(true);

      if (cardPublicId) {
        openModal("CARD");
      }
    }
  }, [
    router.isReady,
    isRouteLoaded,
    setIsRouteLoaded,
    cardPublicId,
    openModal,
  ]);

  return (
    <>
      <PageHead
        title={`${data?.name ?? t`Board`} | ${data?.workspace.name ?? t`Workspace`}`}
      />
      <style jsx global>{`
        html {
          height: 100vh;
          overflow: hidden;
        }
      `}</style>

      <div
        style={shellStyle}
        className="relative flex h-screen flex-col bg-light-100 px-4 pt-4 dark:bg-dark-50"
      >
        <div
          className={twMerge(
            "relative h-full overflow-hidden rounded-md border pb-8 dark:border-dark-200",
            background &&
              "border-white/15 shadow-[0_0_0_100vmax_rgb(0_0_0/0.5)] dark:border-white/15",
          )}
        >
          {!background && <PatternedBackground />}
          <BoardHeader
            hasBackground={!!background}
            canExpand={false}
            title={
              isLoading || !router.isReady ? (
                <div className="flex h-8 items-center">
                  <div className="h-4 w-32 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
                </div>
              ) : (
                <h1 title={data?.name} className="truncate">
                  {data?.name}
                </h1>
              )
            }
            people={
              data && (
                <div className={headerBadgeClass}>
                  <HiOutlineLockClosed />
                  {t`View only`}
                </div>
              )
            }
            tools={
              data &&
              !openPage && (
                <Filters
                  labels={data.labels}
                  members={[]}
                  lists={data.allLists}
                  isLoading={isLoading}
                />
              )
            }
            tabs={
              tabs.length > 1 && (
                <TabRow openTabId={openPage?.publicId ?? "board"}>
                  {tabs.map((tab) => {
                    const isOpen =
                      tab.publicId === (openPage?.publicId ?? "board");
                    return (
                      <div key={tab.publicId} className={tabClass(isOpen)}>
                        <TabLink
                          type={tab.type}
                          name={tabLabel(tab)}
                          href={tabUrl(
                            `/${data?.workspace.slug}/${data?.slug}${
                              router.asPath.includes("?")
                                ? router.asPath.slice(
                                    router.asPath.indexOf("?"),
                                  )
                                : ""
                            }`,
                            tabs,
                            tab.publicId,
                          )}
                          isOpen={isOpen}
                        />
                      </div>
                    );
                  })}
                </TabRow>
              )
            }
          />

          {openPage && (
            <div className="relative flex h-full min-h-0 flex-col pb-28">
              <PageSheet>
                <PageText key={openPage.publicId} isNarrow={openPage.isNarrow}>
                  <PageTitle>{openPage.name}</PageTitle>
                  <div className="mt-5">
                    <PageEditor
                      content={openPage.content}
                      label={openPage.name}
                    />
                  </div>
                </PageText>
              </PageSheet>
            </div>
          )}

          <div
            hidden={!!openPage}
            ref={scrollRef}
            onMouseDown={onMouseDown}
            className="scrollbar-w-none scrollbar-track-rounded-[4px] scrollbar-thumb-rounded-[4px] scrollbar-h-[8px] relative scrollbar h-full flex-1 snap-x snap-mandatory scroll-pl-[10px] scrollbar-thumb-light-400 scrollbar-track-light-200 overflow-x-scroll overflow-y-hidden overscroll-contain md:snap-none dark:scrollbar-thumb-dark-300 dark:scrollbar-track-dark-100"
          >
            {isLoading || !router.isReady ? (
              <div className="ml-8 flex">
                <div className="0 mr-2.5 h-[500px] w-[18rem] animate-pulse rounded-md bg-light-200 dark:bg-dark-100" />
                <div className="0 mr-2.5 h-[275px] w-[18rem] animate-pulse rounded-md bg-light-200 dark:bg-dark-100" />
                <div className="0 mr-2.5 h-[375px] w-[18rem] animate-pulse rounded-md bg-light-200 dark:bg-dark-100" />
              </div>
            ) : !data && !!boardSlug ? (
              <div className="z-10 flex h-full w-full flex-col items-center justify-center space-y-8 pb-[150px]">
                <div className="flex flex-col items-center">
                  <HiOutlineLockClosed className="h-10 w-10 text-light-800 dark:text-dark-800" />
                  <p className="mt-4 mb-2 text-[14px] font-bold text-light-1000 dark:text-dark-950">
                    {t`Board not found`}
                  </p>
                  <p className="text-[14px] text-light-900 dark:text-dark-900">
                    {t`This board is private or does not exist`}
                  </p>
                </div>
                <Button href={`/${workspaceSlug}`}>{t`View workspace`}</Button>
              </div>
            ) : (
              <div className="flex">
                <div className="min-w-[10px] md:min-w-8" />
                {data?.lists.map((list) => (
                  <div
                    key={list.publicId}
                    className={twMerge(
                      "mr-2.5 h-fit max-w-[18rem] min-w-[18rem] snap-start rounded-lg border-t-4 bg-light-200 pt-1 pr-1 pb-2 pl-2 text-neutral-900 md:snap-align-none dark:bg-dark-100 dark:text-dark-1000",
                      listColumnClass(list.colour),
                    )}
                  >
                    <div className="flex justify-between">
                      <span className="mb-1 block px-3 py-1 text-[14px] font-bold tracking-tight text-neutral-900 dark:text-dark-1000">
                        {list.name}
                      </span>
                      <span className="px-2 py-1 text-[11px] text-light-800 tabular-nums dark:text-dark-800">
                        {list.cards.length}
                      </span>
                    </div>
                    <div className="scrollbar-track-rounded-[4px] scrollbar-thumb-rounded-[4px] scrollbar-w-[8px] z-10 -mt-1.25 -mr-0.25 -ml-1.25 scrollbar h-full max-h-[calc(100dvh-265px)] min-h-8 overflow-y-auto pt-1.25 pr-1.25 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pl-1.25 dark:scrollbar-thumb-dark-600 dark:scrollbar-track-dark-100">
                      {list.cards.map((card) => {
                        return (
                          <Link
                            key={card.publicId}
                            href={{
                              pathname: router.pathname,
                              query: {
                                ...router.query,
                                workspaceSlug: data.workspace.slug,
                                boardSlug: [data.slug, card.publicId],
                              },
                            }}
                            className={`mb-2 flex cursor-pointer! flex-col`}
                            shallow={true}
                            onClick={() => {
                              openModal("CARD");
                            }}
                          >
                            <Card
                              title={card.title}
                              labels={card.labelPublicIds.flatMap(
                                (id) => labelsById.get(id) ?? [],
                              )}
                              checklists={card.checklists}
                              members={[]}
                              description={card.description}
                              comments={card.comments}
                              attachments={card.attachments}
                              dueDate={card.dueDate ?? null}
                              isDone={list.showDone && !!card.completedAt}
                              coverUrl={card.coverUrl}
                            />
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
                <div className="min-w-[calc(100vw-18rem)] md:min-w-3" />
              </div>
            )}
          </div>
        </div>
        <div className={background ? "board-chrome dark relative" : "contents"}>
          <div className="flex h-[54px] items-center justify-center">
            <div className="absolute left-4">
              <ThemeToggle />
              <button
                type="button"
                onClick={handleCopyBoardLink}
                className="rounded-sm p-1.5 transition-all hover:bg-light-200 focus:outline-hidden dark:hover:bg-dark-100"
                aria-label="Copy board URL"
              >
                <HiLink className="h-4 w-4 text-light-900 dark:text-dark-900" />
              </button>
            </div>
          </div>
        </div>
      </div>
      <Popup />
      <Modal modalSize={"md"} positionFromTop={"sm"}>
        <CardModal
          cardPublicId={cardPublicId}
          workspaceSlug={data?.workspace.slug}
          boardSlug={data?.slug}
        />
      </Modal>
    </>
  );
}
