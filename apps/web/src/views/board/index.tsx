import type {
  CollisionDetection,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  UniqueIdentifier,
} from "@dnd-kit/core";
import { useParams } from "next/navigation";
import { useRouter } from "next/router";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { t } from "@lingui/core/macro";
import { keepPreviousData, useMutation } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useForm } from "react-hook-form";
import {
  HiOutlinePlusSmall,
  HiOutlineRectangleStack,
  HiOutlineSquare3Stack3D,
} from "react-icons/hi2";
import { twMerge } from "tailwind-merge";

import {
  useGetBoard,
  useGetBoards,
  useGetCard,
  useGetPagePlace,
  useUpdateBoard,
  useUpdateList,
} from "@kan/api-client/hooks";
import { env } from "@kan/shared/env";

import type { DragData } from "./dnd/types";
import type { BoardCard, BoardList } from "./types";
import type { UpdateCardInput } from "~/utils/cardMutations";
import Button from "~/components/Button";
import { DeleteLabelConfirmation } from "~/components/DeleteLabelConfirmation";
import { LabelForm } from "~/components/LabelForm";
import Modal from "~/components/modal";
import { NewWorkspaceForm } from "~/components/NewWorkspaceForm";
import { PageHead } from "~/components/PageHead";
import PatternedBackground from "~/components/PatternedBackground";
import { Tooltip } from "~/components/Tooltip";
import { EditYouTubeModal } from "~/components/YouTubeEmbed/EditYouTubeModal";
import { useBoardEvents } from "~/hooks/useBoardEvents";
import { useDragToScroll } from "~/hooks/useDragToScroll";
import { usePermissions } from "~/hooks/usePermissions";
import { useScrollRestore } from "~/hooks/useScrollRestore";
import { useTrialEligible } from "~/hooks/useTrialEligible";
import { useKeyboardShortcut } from "~/providers/keyboard-shortcuts";
import { useModal } from "~/providers/modal";
import { usePopup } from "~/providers/popup";
import { useShellBackground } from "~/providers/shell-background";
import { useWorkspace } from "~/providers/workspace";
import { getApiErrorStatus } from "~/utils/apiError";
import {
  boardUrlWithCard,
  boardUrlWithoutCard,
} from "~/utils/board-return-url";
import { useBoardCache } from "~/utils/boardCache";
import { useCardCache } from "~/utils/cardCache";
import { updateCardFromInput } from "~/utils/cardMutations";
import { areaName } from "~/utils/forYou";
import { formatToArray, isPlaceholderPublicId } from "~/utils/helpers";
import { PAGES_URL } from "~/utils/pageUrl";
import { isPublicId } from "~/utils/publicId";
import { BoardLabelsModal } from "~/views/boards/components/BoardLabels";
import CardPanel from "~/views/card/CardPanel";
import { DeleteCardConfirmation } from "~/views/card/components/DeleteCardConfirmation";
import { openTab } from "./boardTabs";
import { findCardInList } from "./boardUpdates";
import BackgroundPicker from "./components/BackgroundPicker";
import BoardDropdown from "./components/BoardDropdown";
import BoardFaces from "./components/BoardFaces";
import BoardHeader, { headerBadgeClass } from "./components/BoardHeader";
import BoardTabs from "./components/BoardTabs";
import CalendarView from "./components/CalendarView";
import { CardContextMenu } from "./components/CardContextMenu";
import { CardDueDateModal } from "./components/CardDueDateModal";
import CardList from "./components/CardList";
import CardPreview from "./components/CardPreview";
import { DeleteBoardConfirmation } from "./components/DeleteBoardConfirmation";
import { DeleteListConfirmation } from "./components/DeleteListConfirmation";
import FileView from "./components/FileView";
import Filters from "./components/Filters";
import List from "./components/List";
import { MoveBoardForm } from "./components/MoveBoardForm";
import MyTasks from "./components/MyTasks";
import { NewCardForm } from "./components/NewCardForm";
import { NewListForm } from "./components/NewListForm";
import { NewTemplateForm } from "./components/NewTemplateForm";
import PageView, { PageSheet, PageSkeleton } from "./components/PageView";
import TaskFilters from "./components/TaskFilters";
import { UpdateBoardSlugForm } from "./components/UpdateBoardSlugForm";
import ViewAs from "./components/ViewAs";
import VisibilityButton from "./components/VisibilityButton";
import { createBoardCollisionDetection } from "./dnd/collision";
import { isHidingDone } from "./hideDone";
import { selectResolvedBoard, withoutDone } from "./resolveBoard";
import { useCardQuickActions } from "./useCardQuickActions";
import { useTabActions } from "./useTabActions";

interface UpdateBoardInput {
  boardPublicId: string;
  name: string;
}

type PublicListId = string;

function getEventData(
  entity: { data: { current: unknown } } | null | undefined,
): DragData | undefined {
  return entity?.data.current as DragData | undefined;
}

export default function BoardPage({ isTemplate }: { isTemplate?: boolean }) {
  const params = useParams() as { boardId: string | string[] } | null;
  const router = useRouter();
  const boardCache = useBoardCache();
  const cardCache = useCardCache();
  const { showPopup } = usePopup();
  const { workspace, selectWorkspaceById } = useWorkspace();
  const {
    openModal,
    modalContentType,
    entityId,
    isOpen,
    modalStates,
    clearModalState,
  } = useModal();
  const [selectedPublicListId, setSelectedPublicListId] =
    useState<PublicListId>("");
  const [newCardInitialDueDate, setNewCardInitialDueDate] =
    useState<Date | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  const { ref: scrollRef, onMouseDown } = useDragToScroll({
    enabled: true,
    direction: "horizontal",
  });

  const {
    canCreateList,
    canEditList,
    canEditCard,
    canEditBoard,
    canManageWorkspace,
    canCreateCard,
  } = usePermissions();

  const boardId = params?.boardId
    ? Array.isArray(params.boardId)
      ? params.boardId[0]
      : params.boardId
    : null;
  // The open card is in ?card=, everything else is the board's own.
  const boardUrl = boardUrlWithoutCard(router.asPath);
  const [cardInUrl] = formatToArray(router.query.card);
  const openCardId = isPublicId(cardInUrl) ? cardInUrl : null;

  const openNewListForm = useCallback(
    (publicBoardId: string) => {
      openModal("NEW_LIST");
      setSelectedPublicListId(publicBoardId);
    },
    [openModal],
  );

  const updateBoard = useUpdateBoard();

  const { register, handleSubmit, setValue } = useForm<UpdateBoardInput>({
    values: {
      boardPublicId: boardId ?? "",
      name: "",
    },
  });

  const onSubmit = (values: UpdateBoardInput) => {
    updateBoard.mutate({
      boardPublicId: values.boardPublicId,
      data: { name: values.name },
    });
  };

  const semanticFilters = formatToArray(router.query.dueDate) as (
    | "overdue"
    | "today"
    | "tomorrow"
    | "next-week"
    | "next-month"
    | "no-due-date"
  )[];

  const boardType: "regular" | "template" = isTemplate ? "template" : "regular";

  const isFreeCloudPlan =
    env("NEXT_PUBLIC_KAN_ENV") === "cloud" && workspace.plan === "free";

  const upgradeUrl = `/upgrade/select-plan?plan=team&workspacePublicId=${workspace.publicId}&returnUrl=${encodeURIComponent(router.asPath)}`;

  const queryParams = {
    boardPublicId: boardId ?? "",
    members: formatToArray(router.query.members),
    agents: formatToArray(router.query.agents),
    labels: formatToArray(router.query.labels),
    lists: formatToArray(router.query.lists),
    ...(semanticFilters.length > 0 && {
      dueDateFilters: semanticFilters,
    }),
    type: boardType,
    cardView: "summary" as const,
  };
  const { boardPublicId: _boardPublicId, ...boardQueryParams } = queryParams;

  const {
    data: wholeBoard,
    isSuccess,
    isLoading: isQueryLoading,
    error,
  } = useGetBoard(queryParams.boardPublicId, boardQueryParams, {
    query: {
      enabled: !!boardId,
      placeholderData: keepPreviousData,
      retry: false,
      select: selectResolvedBoard,
    },
  });

  const hidesDone = !isTemplate && isHidingDone(router.query);
  const boardData = useMemo(
    () => (wholeBoard && hidesDone ? withoutDone(wholeBoard) : wholeBoard),
    [wholeBoard, hidesDone],
  );

  // While a board loads, the last one's data is still here. The list of boards
  // already knows what the new one is drawn on, and what it opens on.
  const { data: listed } = useGetBoards(
    workspace.publicId,
    { type: boardType, archived: "false" },
    {
      query: {
        enabled: !!workspace.publicId && !isTemplate,
        select: (res) =>
          res.data.results.find(({ publicId }) => publicId === boardId),
      },
    },
  );

  // Someone's own area is a board too, without lists. Its tasks are on others.
  const person = boardData?.forYou ?? null;
  const canEditPages = canEditBoard || !!person?.isYou;
  const { data: openCardBoardId } = useGetCard(openCardId ?? "", {
    query: {
      enabled: !!openCardId && !!person,
      select: (res) => res.data.list.board.publicId,
    },
  });
  /** Where the labels of the open card are, and who can be on it. */
  const cardBoardId = (person ? openCardBoardId : boardId) ?? "";

  // While a board loads, the last one's tabs are still here.
  const tabs = useMemo(
    () =>
      boardData?.publicId === boardId
        ? boardData?.tabs.filter(
            ({ type }) => !(isTemplate && type === "calendar"),
          )
        : undefined,
    [boardData, boardId, isTemplate],
  );
  // What isn't here may have gone to the workspace's Pages since.
  const [askedView] = formatToArray(router.query.view);
  const is404 = getApiErrorStatus(error) === 404;
  const isPageElsewhere =
    isPublicId(askedView) &&
    (is404 || (!!tabs && !tabs.some((tab) => tab.publicId === askedView)));
  const { data: isInPages, isLoading: isLookingForPage } = useGetPagePlace(
    askedView ?? "",
    {
      query: {
        enabled: isPageElsewhere,
        retry: false,
        select: (res) => res.data.isInPages,
      },
    },
  );
  const isLeavingForPages =
    !!boardData?.isPagesArea ||
    (isPageElsewhere && (isLookingForPage || !!isInPages));
  const currentTab =
    tabs && !isLeavingForPages ? openTab(tabs, askedView) : undefined;
  // Null while it isn't known yet.
  const view =
    (currentTab?.type === "file" ? "page" : currentTab?.type) ??
    (isPublicId(askedView)
      ? "page"
      : router.query.view === "calendar" && !isTemplate
        ? "calendar"
        : (listed?.opensOn ?? null));

  const trialEligible = useTrialEligible(
    workspace.publicId,
    view === "calendar" && isFreeCloudPlan,
  );

  const goesToPages =
    !!boardData?.isPagesArea || (isPageElsewhere && isInPages);
  useEffect(() => {
    if (!router.isReady || !boardId || isQueryLoading) return;
    if (goesToPages)
      void router.replace(
        isPublicId(askedView)
          ? `${PAGES_URL}/${askedView}${window.location.hash}`
          : PAGES_URL,
      );
    else if ((is404 || !boardData) && !isLeavingForPages)
      void router.replace("/404");
  }, [
    router,
    boardId,
    isQueryLoading,
    is404,
    boardData,
    askedView,
    goesToPages,
    isLeavingForPages,
  ]);

  const background =
    boardData?.publicId === boardId || !listed
      ? (boardData?.background ?? null)
      : listed.background;
  useShellBackground(background);
  const [isBackgroundPickerOpen, setIsBackgroundPickerOpen] = useState(false);

  const boardWorkspacePublicId = boardData?.workspace.publicId;
  useEffect(() => {
    if (boardWorkspacePublicId) selectWorkspaceById(boardWorkspacePublicId);
  }, [boardWorkspacePublicId, selectWorkspaceById]);

  const canMoveToPages =
    canEditBoard && !isTemplate && (!person || person.isYou);
  const tabActions = useTabActions({
    boardPublicId: boardId ?? "",
    tabs: tabs ?? [],
    openTabId: currentTab?.publicId,
    isTemplate: !!isTemplate,
    canMoveToPages:
      canMoveToPages && (currentTab?.type !== "file" || canManageWorkspace),
  });

  const refetchBoard = async () => {
    if (!boardId) return;
    await Promise.all([
      boardCache.refetch(queryParams.boardPublicId),
      // Labels are changed from an open card too.
      openCardId && cardCache.byId.invalidate({ cardPublicId: openCardId }),
    ]);
  };

  useEffect(() => {
    if (boardId) {
      setIsInitialLoading(false);
    }
  }, [boardId]);

  const isLoading = isInitialLoading || isQueryLoading;

  useScrollRestore(
    boardId,
    scrollRef,
    router,
    !isLoading && (boardData?.lists.length ?? 0) > 0,
  );

  const updateListMutation = useUpdateList({
    mutation: {
      onMutate: async (args) => {
        await boardCache.cancel();

        const currentState = boardCache.getData(queryParams);

        boardCache.setData(queryParams, (oldBoard) => {
          if (!oldBoard) return oldBoard;

          const moved = oldBoard.lists.find(
            (list) => list.publicId === args.listPublicId,
          );
          const { afterListPublicId, beforeListPublicId } = args.data;
          const lists = oldBoard.lists.filter((list) => list !== moved);
          const anchor = lists.findIndex(
            (list) =>
              list.publicId === (afterListPublicId ?? beforeListPublicId),
          );
          if (!moved || anchor === -1) return oldBoard;

          lists.splice(afterListPublicId ? anchor + 1 : anchor, 0, moved);
          return { ...oldBoard, lists };
        });

        return { previousState: currentState };
      },
      onError: (_error, _newList, context) => {
        boardCache.setData(queryParams, context?.previousState);
        showPopup({
          header: t`Unable to update list`,
          message: t`Please try again later, or contact customer support.`,
          icon: "error",
        });
      },
      onSettled: async () => {
        await boardCache.invalidate(queryParams.boardPublicId);
      },
    },
  });

  const updateCardMutation = useMutation({
    mutationFn: ({
      fallbackBeforeCardPublicId,
      ...args
    }: UpdateCardInput & { fallbackBeforeCardPublicId?: string }) =>
      updateCardFromInput(args).catch((error: unknown) => {
        // The anchor card may have moved since this board loaded.
        if (!fallbackBeforeCardPublicId || getApiErrorStatus(error) !== 400)
          throw error;
        const { afterCardPublicId: _after, ...rest } = args;
        return updateCardFromInput({
          ...rest,
          beforeCardPublicId: fallbackBeforeCardPublicId,
        });
      }),
    onMutate: async (args) => {
      await boardCache.cancel();

      const currentState = boardCache.getData(queryParams);

      boardCache.setData(queryParams, (oldBoard) => {
        if (!oldBoard) return oldBoard;

        const card = oldBoard.lists
          .flatMap((list) => list.cards)
          .find((card) => card.publicId === args.cardPublicId);
        const lists = oldBoard.lists.map((list) => ({
          ...list,
          cards: list.cards.filter((c) => c.publicId !== args.cardPublicId),
        }));
        const destination = lists.find(
          (list) => list.publicId === args.listPublicId,
        );

        if (!card || !destination) return oldBoard;

        const anchor = args.afterCardPublicId ?? args.beforeCardPublicId;
        const anchorIndex = destination.cards.findIndex(
          (c) => c.publicId === anchor,
        );
        const destIndex =
          anchorIndex >= 0
            ? anchorIndex + (args.afterCardPublicId ? 1 : 0)
            : (args.index ?? destination.cards.length);
        destination.cards.splice(destIndex, 0, card);

        return { ...oldBoard, lists };
      });

      return { previousState: currentState };
    },
    onError: (_error, _newList, context) => {
      boardCache.setData(queryParams, context?.previousState);
      showPopup({
        header: t`Unable to update card`,
        message: t`Please try again later, or contact customer support.`,
        icon: "error",
      });
    },
    onSettled: async () => {
      await boardCache.invalidate(queryParams.boardPublicId);
    },
  });

  const quickActions = useCardQuickActions(queryParams);
  useBoardEvents(boardId ?? undefined);
  useBoardEvents(person && openCardId ? openCardBoardId : undefined);

  // A label created from a card's menu is added to that card.
  const newLabelCardId = useRef<string | null>(null);
  const { setLabel } = quickActions;
  useEffect(() => {
    const labelPublicId = modalStates.NEW_LABEL_CREATED as string | undefined;
    if (labelPublicId && newLabelCardId.current) {
      setLabel.mutate({
        cardPublicId: newLabelCardId.current,
        labelPublicId,
        on: true,
      });
      clearModalState("NEW_LABEL_CREATED");
    }
    if (!isOpen) newLabelCardId.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalStates.NEW_LABEL_CREATED, isOpen]);

  const toggleDone = (card: BoardCard) =>
    quickActions.setCompleted.mutate({
      cardPublicId: card.publicId,
      completed: !card.completedAt,
    });

  const boardName = boardData?.name;
  useEffect(() => {
    if (isSuccess) {
      setValue("name", boardName || "");
    }
    // Only when the name changes, so a refetch doesn't undo one being typed.
  }, [isSuccess, boardName, setValue]);

  const firstListId = boardData?.lists[0]?.publicId;
  const canAddCard =
    canCreateCard && !!firstListId && !isPlaceholderPublicId(firstListId);

  const openNewCard = useCallback(
    (dueDate: Date | null) => {
      if (!canAddCard || !firstListId) return;
      setSelectedPublicListId(firstListId);
      setNewCardInitialDueDate(dueDate);
      openModal("NEW_CARD");
    },
    [canAddCard, firstListId, openModal],
  );

  const openNewCardForDate = (date: Date) => {
    if (!isFreeCloudPlan) openNewCard(date);
  };

  const { tooltipContent: addCardTooltip } = useKeyboardShortcut(
    useMemo(
      () => ({
        type: "PRESS" as const,
        stroke: { key: "C" },
        action: () => openNewCard(null),
        description: t`Add card`,
        group: "ACTIONS" as const,
      }),
      [openNewCard],
    ),
  );

  const handleCalendarCardDrop = (
    cardPublicId: string,
    dueDate: Date,
    onSettled: () => void,
  ) => {
    if (!canEditCard || isFreeCloudPlan) {
      onSettled();
      return;
    }
    quickActions.setDueDate.mutate({ cardPublicId, dueDate }, { onSettled });
  };

  // A card on a page of its own knows its board, but not its filters, nor that
  // it was opened from someone's area.
  const cardReturnQuery =
    person || boardUrl.includes("?")
      ? `?returnUrl=${encodeURIComponent(boardUrl)}`
      : "";
  const getCardHref = (cardPublicId: string) =>
    isTemplate
      ? `/templates/${boardId}/cards/${cardPublicId}${cardReturnQuery}`
      : `/cards/${cardPublicId}${cardReturnQuery}`;

  // The board's address when a card was opened on it from here, so closing the
  // card can go back to that instead of adding to the history.
  const openedFrom = useRef<string | null>(null);

  const openCard = (cardPublicId: string) => {
    const url = boardUrlWithCard(router.asPath, cardPublicId);
    const options = { shallow: true, scroll: false };
    // From one card to the next replaces it: Back closes the panel.
    if (openCardId) return void router.replace(url, undefined, options);
    openedFrom.current = router.asPath;
    void router.push(url, undefined, options);
  };

  const closeCard = () => {
    if (openedFrom.current === boardUrl) router.back();
    else
      void router.replace(boardUrl, undefined, {
        shallow: true,
        scroll: false,
      });
    openedFrom.current = null;
  };

  const openCardListId = boardData?.lists.find((list) =>
    list.cards.some((card) => card.publicId === openCardId),
  )?.publicId;

  // Slide the open card out from under its panel, wherever it is moved to.
  useEffect(() => {
    const board = scrollRef.current;
    if (!openCardId || !board) return;
    const card = board.querySelector(`[data-card-id="${openCardId}"]`);
    const panel = document.querySelector("[data-card-panel]");
    if (!card || !panel) return;
    const hidden =
      card.getBoundingClientRect().right +
      16 -
      panel.getBoundingClientRect().left;
    if (hidden > 0) board.scrollBy({ left: hidden, behavior: "smooth" });
  }, [openCardId, openCardListId, scrollRef]);

  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
  const [activeWidth, setActiveWidth] = useState<number | null>(null);
  const [dragCardsByList, setDragCardsByList] = useState<Record<
    string,
    BoardCard[]
  > | null>(null);
  const [dragListOrder, setDragListOrder] = useState<BoardList[] | null>(null);
  const lastOverIdRef = useRef<UniqueIdentifier | null>(null);

  useEffect(() => {
    if (activeId == null) return;
    document.body.style.cursor = "grabbing";
    return () => {
      document.body.style.cursor = "";
    };
  }, [activeId]);

  const baseCardsByList = useMemo(() => {
    const map: Record<string, BoardCard[]> = {};
    boardData?.lists.forEach((list) => {
      map[list.publicId] = list.cards;
    });
    return map;
  }, [boardData]);

  const cardsByList = dragCardsByList ?? baseCardsByList;
  const lists = useMemo(
    () => dragListOrder ?? boardData?.lists ?? [],
    [dragListOrder, boardData?.lists],
  );
  // See the comment in CardList.tsx: dnd-kit disables the reflow
  // transition for a frame whenever the items array reference changes, so
  // this needs to stay stable across renders that don't actually reorder
  // the lists.
  const listIds = useMemo(() => lists.map((list) => list.publicId), [lists]);

  const collisionDetectionStrategy: CollisionDetection = useMemo(
    () => createBoardCollisionDetection(lastOverIdRef),
    [],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const canScroll = useCallback(
    (element: Element) =>
      element === scrollRef.current ||
      element.hasAttribute("data-list-scroll-id"),
    [scrollRef],
  );

  const handleDragStart = ({ active }: DragStartEvent): void => {
    setActiveId(active.id);
    setActiveWidth(active.rect.current.initial?.width ?? null);
    if (getEventData(active)?.type === "CARD") {
      setDragCardsByList(baseCardsByList);
    }
  };

  const handleDragOver = ({ active, over }: DragOverEvent): void => {
    if (!over) return;

    const activeData = getEventData(active);
    if (activeData?.type !== "CARD") return;

    const overData = getEventData(over);
    const destListPublicId =
      overData?.type === "CARD" || overData?.type === "LIST_BODY"
        ? overData.listPublicId
        : undefined;
    if (!destListPublicId) return;

    setDragCardsByList((current) => {
      const lists = current ?? baseCardsByList;
      const sourceListPublicId = Object.keys(lists).find((listId) =>
        lists[listId]?.some((card) => card.publicId === active.id),
      );

      if (!sourceListPublicId || sourceListPublicId === destListPublicId) {
        return current;
      }

      const sourceCards = lists[sourceListPublicId] ?? [];
      const activeIndex = sourceCards.findIndex(
        (card) => card.publicId === active.id,
      );
      const movedCard = sourceCards[activeIndex];
      if (!movedCard) return current;

      const destCards = lists[destListPublicId] ?? [];
      const overIndex =
        overData?.type === "CARD"
          ? destCards.findIndex((card) => card.publicId === over.id)
          : -1;

      let insertAt: number;
      if (overIndex === -1) {
        insertAt = destCards.length;
      } else {
        const overRect = over.rect;
        const isBelowOverItem =
          active.rect.current.translated &&
          active.rect.current.translated.top > overRect.top + overRect.height;
        insertAt = overIndex + (isBelowOverItem ? 1 : 0);
      }

      return {
        ...lists,
        [sourceListPublicId]: [
          ...sourceCards.slice(0, activeIndex),
          ...sourceCards.slice(activeIndex + 1),
        ],
        [destListPublicId]: [
          ...destCards.slice(0, insertAt),
          movedCard,
          ...destCards.slice(insertAt),
        ],
      };
    });
  };

  const handleDragEnd = ({ active, over }: DragEndEvent): void => {
    setActiveId(null);
    setActiveWidth(null);
    const activeData = getEventData(active);
    const activeIdStr = String(active.id);

    if (activeData?.type === "LIST") {
      const currentLists = boardData?.lists;
      if (
        !over ||
        !canEditList ||
        isPlaceholderPublicId(activeIdStr) ||
        !currentLists
      ) {
        return;
      }
      if (getEventData(over)?.type !== "LIST") return;

      const oldIndex = currentLists.findIndex(
        (list) => list.publicId === active.id,
      );
      const newIndex = currentLists.findIndex(
        (list) => list.publicId === over.id,
      );
      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;

      const newOrder = arrayMove(currentLists, oldIndex, newIndex);
      setDragListOrder(newOrder);
      const after = newOrder[newIndex - 1]?.publicId;
      const before = newOrder[newIndex + 1]?.publicId;

      updateListMutation.mutate(
        {
          listPublicId: activeIdStr,
          data: after
            ? { afterListPublicId: after }
            : { beforeListPublicId: before },
        },
        { onSettled: () => setDragListOrder(null) },
      );
      return;
    }

    if (activeData?.type === "CARD") {
      const finalLists = dragCardsByList ?? baseCardsByList;

      if (!over || !canEditCard || isPlaceholderPublicId(activeIdStr)) {
        setDragCardsByList(null);
        return;
      }

      const overData = getEventData(over);
      const destListPublicId =
        overData?.type === "CARD" || overData?.type === "LIST_BODY"
          ? overData.listPublicId
          : undefined;
      if (!destListPublicId || isPlaceholderPublicId(destListPublicId)) {
        setDragCardsByList(null);
        return;
      }

      const destCards = finalLists[destListPublicId] ?? [];
      const activeIndex = destCards.findIndex(
        (card) => card.publicId === active.id,
      );
      if (activeIndex === -1) {
        setDragCardsByList(null);
        return;
      }
      const rawOverIndex =
        overData?.type === "CARD"
          ? destCards.findIndex((card) => card.publicId === over.id)
          : -1;
      const overIndex =
        rawOverIndex === -1 ? destCards.length - 1 : rawOverIndex;

      const finalPreview = {
        ...finalLists,
        [destListPublicId]: arrayMove(destCards, activeIndex, overIndex),
      };
      const finalOrder = (finalPreview[destListPublicId] ?? []).filter(
        (card) =>
          card.publicId === active.id || !isPlaceholderPublicId(card.publicId),
      );
      const finalIndex = finalOrder.findIndex(
        (card) => card.publicId === active.id,
      );
      const afterCardPublicId = finalOrder[finalIndex - 1]?.publicId;
      const beforeCardPublicId = finalOrder[finalIndex + 1]?.publicId;

      setDragCardsByList(finalPreview);

      updateCardMutation.mutate(
        {
          cardPublicId: activeIdStr,
          listPublicId: destListPublicId,
          ...(afterCardPublicId
            ? {
                afterCardPublicId,
                fallbackBeforeCardPublicId: beforeCardPublicId,
              }
            : beforeCardPublicId && { beforeCardPublicId }),
        },
        { onSettled: () => setDragCardsByList(null) },
      );
    }
  };

  const activeCard = useMemo(() => {
    if (activeId == null) return null;
    for (const cards of Object.values(cardsByList)) {
      const found = cards.find((card) => card.publicId === activeId);
      if (found) return found;
    }
    return null;
  }, [activeId, cardsByList]);

  const renderModalContent = () => {
    return (
      <>
        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "DELETE_BOARD"}
        >
          <DeleteBoardConfirmation
            isTemplate={!!isTemplate}
            boardPublicId={boardId ?? ""}
          />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "DELETE_LIST"}
        >
          <DeleteListConfirmation
            listPublicId={selectedPublicListId}
            queryParams={queryParams}
          />
        </Modal>

        <Modal
          modalSize="md"
          isVisible={isOpen && modalContentType === "NEW_CARD"}
        >
          <NewCardForm
            isTemplate={!!isTemplate}
            boardData={boardData}
            listPublicId={selectedPublicListId}
            queryParams={queryParams}
            initialDueDate={newCardInitialDueDate}
            onOpenCard={openCard}
          />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "NEW_LIST"}
        >
          <NewListForm
            boardPublicId={boardId ?? ""}
            queryParams={queryParams}
          />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "NEW_WORKSPACE"}
        >
          <NewWorkspaceForm />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "NEW_LABEL"}
        >
          <LabelForm boardPublicId={cardBoardId} refetch={refetchBoard} />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "EDIT_LABEL"}
        >
          <LabelForm
            boardPublicId={cardBoardId}
            refetch={refetchBoard}
            isEdit
          />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "DELETE_LABEL"}
        >
          <DeleteLabelConfirmation
            refetch={refetchBoard}
            labelPublicId={entityId}
          />
        </Modal>

        {!isTemplate && boardId && (
          <BoardLabelsModal
            boardPublicId={boardId}
            archived={boardData?.isArchived ?? false}
          />
        )}

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "UPDATE_BOARD_SLUG"}
        >
          <UpdateBoardSlugForm
            boardPublicId={boardId ?? ""}
            workspaceSlug={workspace.slug ?? ""}
            boardSlug={boardData?.slug ?? ""}
            queryParams={queryParams}
          />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "MOVE_BOARD"}
        >
          <MoveBoardForm boardPublicId={boardId ?? ""} />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "CREATE_TEMPLATE"}
        >
          <NewTemplateForm
            workspacePublicId={workspace.publicId}
            sourceBoardPublicId={boardId ?? ""}
            sourceBoardName={boardData?.name ?? ""}
          />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "EDIT_YOUTUBE"}
        >
          <EditYouTubeModal />
        </Modal>

        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "CARD_DUE_DATE"}
        >
          <CardDueDateModal
            dueDate={
              boardData && findCardInList(boardData, entityId)?.card.dueDate
            }
            weekStartsOn={workspace.weekStartDay}
            onSelect={(dueDate) =>
              quickActions.setDueDate.mutate({
                cardPublicId: entityId,
                dueDate,
              })
            }
          />
        </Modal>
        <Modal
          modalSize="sm"
          isVisible={isOpen && modalContentType === "DELETE_CARD"}
        >
          <DeleteCardConfirmation
            cardPublicId={entityId}
            boardPublicId={cardBoardId}
            returnUrl={entityId === openCardId ? boardUrl : router.asPath}
          />
        </Modal>
      </>
    );
  };

  const header = {
    title: (
      <>
        {isLoading && !boardData && (
          <div className="flex h-8 items-center">
            <div className="h-4 w-32 animate-pulse rounded bg-light-300 dark:bg-dark-300" />
          </div>
        )}
        {person && (
          <h1 className="truncate" title={areaName(person)}>
            {areaName(person)}
          </h1>
        )}
        {boardData && !person && (
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="min-w-0 flex-1 focus-visible:outline-hidden"
          >
            <input
              id="name"
              type="text"
              aria-label={t`Board name`}
              {...register("name")}
              onBlur={canEditBoard ? handleSubmit(onSubmit) : undefined}
              readOnly={!canEditBoard}
              // As wide as the name, so the tabs can follow it.
              size={Math.max(4, boardData.name.length)}
              className="block field-sizing-content max-w-full truncate border-0 bg-transparent p-0 text-[length:inherit] leading-[inherit] tracking-[inherit] focus:ring-0 focus-visible:outline-hidden"
            />
          </form>
        )}
        {!boardData && !isLoading && (
          <p className="truncate">
            {t`${isTemplate ? "Template" : "Board"} not found`}
          </p>
        )}
      </>
    ),
    people: (
      <>
        {isTemplate && (
          <div className={headerBadgeClass}>
            <HiOutlineRectangleStack />
            {t`Template`}
          </div>
        )}
        {person && <ViewAs person={person} />}
        {!isTemplate && boardData && !person && (
          <>
            <VisibilityButton
              visibility={boardData.visibility}
              boardPublicId={boardId ?? ""}
              boardSlug={boardData.slug}
              queryParams={queryParams}
              isLoading={false}
              isAdmin={workspace.role === "admin"}
            />
            <BoardFaces board={boardData} />
          </>
        )}
      </>
    ),
    tools: (
      <>
        {person && boardId && view === "tasks" && (
          <TaskFilters boardPublicId={boardId} />
        )}
        {!isTemplate && boardData && !person && (
          <>
            {view !== "page" && (
              <Filters
                labels={boardData.labels}
                members={boardData.workspace.members.filter(
                  (member) => member.user !== null,
                )}
                agents={boardData.agents}
                assignedMemberPublicIds={
                  new Set(boardData.assignedMemberPublicIds)
                }
                lists={boardData.allLists}
                canHideDone
                isLoading={!boardData}
              />
            )}
          </>
        )}
        {view && view !== "page" && !person && (
          <Tooltip
            content={
              !canCreateCard
                ? t`You don't have permission`
                : firstListId
                  ? addCardTooltip
                  : t`Add a list first`
            }
          >
            <Button
              size="sm"
              onClick={() => openNewCard(null)}
              disabled={!canAddCard}
            >
              <span className="flex items-center gap-2">
                <HiOutlinePlusSmall className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline @max-[800px]/board-header:sr-only">{t`Add card`}</span>
              </span>
            </Button>
          </Tooltip>
        )}
      </>
    ),
    menu: (
      <>
        <BoardDropdown
          isTemplate={!!isTemplate}
          isForYou={!!person}
          canEditPages={canEditPages}
          isLoading={!boardData}
          boardPublicId={boardId ?? ""}
          isArchived={boardData?.isArchived ?? false}
          isFavorite={boardData?.favorite}
          boardName={boardData?.name}
          workspaceSlug={workspace.slug ?? ""}
          boardSlug={boardData?.slug ?? ""}
          visibility={boardData?.visibility ?? "private"}
          onChangeBackground={() => setIsBackgroundPickerOpen(true)}
          onCreateList={
            boardId && canCreateList
              ? () => openNewListForm(boardId)
              : undefined
          }
        />
      </>
    ),
    tabs:
      tabs && boardId && (canEditPages || tabs.length > 1) ? (
        <BoardTabs
          boardPublicId={boardId}
          tabs={tabs}
          openTabId={currentTab?.publicId}
          canEdit={canEditPages}
          filesFrom={
            canManageWorkspace ? boardData?.workspace.publicId : undefined
          }
          pagesOf={canMoveToPages ? boardData?.workspace.publicId : undefined}
          isPublicBoard={boardData?.visibility === "public"}
          isTemplate={!!isTemplate}
        />
      ) : null,
  };

  return (
    <>
      <PageHead
        title={`${person ? areaName(person) : (boardData?.name ?? (isTemplate ? t`Template` : t`Board`))} | ${workspace.name}`}
      />
      <div
        data-card-panel-area
        className="relative flex h-full flex-col overflow-hidden"
      >
        {!background && <PatternedBackground />}
        {isBackgroundPickerOpen && boardId && (
          <BackgroundPicker
            boardPublicId={boardId}
            background={background}
            onClose={() => setIsBackgroundPickerOpen(false)}
          />
        )}
        <BoardHeader {...header} hasBackground={!!background} canExpand />

        <CardContextMenu
          board={boardData}
          actions={quickActions}
          getCardHref={getCardHref}
          isTemplate={!!isTemplate}
          weekStartsOn={workspace.weekStartDay}
          onCreateLabel={(cardPublicId) => {
            newLabelCardId.current = cardPublicId;
            openModal("NEW_LABEL");
          }}
          onMoved={
            view === "calendar"
              ? (listName) =>
                  showPopup({
                    header: t`Card moved`,
                    message: t`The card is now in ${listName}.`,
                    icon: "success",
                  })
              : undefined
          }
        >
          {!view ? (
            <div className="flex-1" />
          ) : view === "page" && !currentTab ? (
            <PageSheet>
              <PageSkeleton />
            </PageSheet>
          ) : tabs && boardId && currentTab?.type === "file" ? (
            <FileView
              key={currentTab.publicId}
              tab={currentTab}
              actions={tabActions}
              canEditBoard={canEditPages}
            />
          ) : tabs && currentTab && boardData && view === "page" ? (
            <PageView
              tab={currentTab}
              actions={tabActions}
              board={boardData}
              canEdit={canEditCard || !!person?.isYou}
              canEditBoard={canEditPages}
              isTemplate={!!isTemplate}
            />
          ) : view === "tasks" && person && boardId ? (
            <MyTasks
              // What was checked off stays with whose it was.
              key={boardId}
              boardPublicId={boardId}
              weekStartsOn={workspace.weekStartDay}
              openCardId={openCardId}
              getCardHref={getCardHref}
              onOpenCard={openCard}
            />
          ) : view === "calendar" ? (
            boardData && (
              <div
                className={
                  background
                    ? "-mt-4 flex min-h-0 flex-1 flex-col bg-light-50 pt-4 dark:bg-dark-50"
                    : "contents"
                }
              >
                <CalendarView
                  lists={boardData.lists}
                  cardPrefix={boardData.workspace.cardPrefix}
                  weekStartsOn={workspace.weekStartDay}
                  canEditCard={canEditCard}
                  canCreateCard={canCreateCard}
                  getCardHref={getCardHref}
                  onOpenCard={openCard}
                  openCardId={openCardId}
                  isLocked={isFreeCloudPlan}
                  trialEligible={trialEligible}
                  upgradeUrl={upgradeUrl}
                  onDateClick={openNewCardForDate}
                  onCardDrop={handleCalendarCardDrop}
                />
              </div>
            )
          ) : (
            <div
              ref={scrollRef}
              onMouseDown={onMouseDown}
              className={`scrollbar-w-none scrollbar-track-rounded-[4px] scrollbar-thumb-rounded-[4px] scrollbar-h-[8px] z-0 scrollbar flex-1 snap-x snap-mandatory scroll-pl-[10px] scrollbar-thumb-light-400 scrollbar-track-light-200 overflow-x-scroll overflow-y-hidden overscroll-contain md:snap-none dark:scrollbar-thumb-dark-300 dark:scrollbar-track-dark-100`}
            >
              {isLoading ? (
                <div className="ml-8 flex">
                  <div className="0 mr-2.5 h-[500px] w-[18rem] animate-pulse rounded-md bg-light-200 dark:bg-dark-100" />
                  <div className="0 mr-2.5 h-[275px] w-[18rem] animate-pulse rounded-md bg-light-200 dark:bg-dark-100" />
                  <div className="0 mr-2.5 h-[375px] w-[18rem] animate-pulse rounded-md bg-light-200 dark:bg-dark-100" />
                </div>
              ) : boardData ? (
                <>
                  {boardData.lists.length === 0 ? (
                    <div className="z-10 flex h-full w-full flex-col items-center justify-center space-y-8 pb-[150px]">
                      <div
                        className={twMerge(
                          "flex flex-col items-center",
                          background &&
                            "rounded-lg bg-light-50 px-8 py-6 dark:bg-dark-100",
                        )}
                      >
                        <HiOutlineSquare3Stack3D className="h-10 w-10 text-light-800 dark:text-dark-800" />
                        <p className="mt-4 mb-2 text-[14px] font-bold text-light-1000 dark:text-dark-950">
                          {t`No lists`}
                        </p>
                        <p className="text-[14px] text-light-900 dark:text-dark-900">
                          {canCreateList
                            ? t`Get started by creating a new list`
                            : t`No lists have been created yet`}
                        </p>
                      </div>
                      <Tooltip
                        content={
                          !canCreateList
                            ? t`You don't have permission`
                            : undefined
                        }
                      >
                        <Button
                          onClick={() => {
                            if (boardId && canCreateList)
                              openNewListForm(boardId);
                          }}
                          disabled={!canCreateList}
                        >
                          {t`Create new list`}
                        </Button>
                      </Tooltip>
                    </div>
                  ) : (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={collisionDetectionStrategy}
                      autoScroll={{ canScroll }}
                      onDragStart={handleDragStart}
                      onDragOver={handleDragOver}
                      onDragEnd={handleDragEnd}
                    >
                      <SortableContext
                        items={listIds}
                        strategy={horizontalListSortingStrategy}
                      >
                        <div className="flex w-max">
                          <div className="min-w-[10px] md:min-w-8" />
                          {lists.map((list) => (
                            <List
                              key={`list.${list.publicId}`}
                              list={list}
                              cardCount={
                                (cardsByList[list.publicId] ?? list.cards)
                                  .length
                              }
                              setSelectedPublicListId={(publicListId) => {
                                setNewCardInitialDueDate(null);
                                setSelectedPublicListId(publicListId);
                              }}
                            >
                              <CardList
                                listPublicId={list.publicId}
                                cards={cardsByList[list.publicId] ?? list.cards}
                                cardPrefix={boardData.workspace.cardPrefix}
                                showCardId={list.showCardId}
                                canEditCard={!!canEditCard}
                                freezeHeight={dragCardsByList !== null}
                                getCardHref={getCardHref}
                                onOpenCard={openCard}
                                openCardId={openCardId}
                                onToggleDone={
                                  canEditCard && !isTemplate && list.showDone
                                    ? toggleDone
                                    : undefined
                                }
                              />
                            </List>
                          ))}
                          {canCreateList && boardId && (
                            <button
                              type="button"
                              onClick={() => openNewListForm(boardId)}
                              className={twMerge(
                                "mr-2.5 flex h-fit min-w-[18rem] snap-start items-center gap-1.5 rounded-lg border border-dashed border-light-600 px-3 py-2.5 text-[14px] font-medium text-light-900 transition-colors hover:bg-light-200 hover:text-light-1000 md:snap-align-none dark:border-dark-500 dark:text-dark-900 dark:hover:bg-dark-100 dark:hover:text-dark-1000",
                                background &&
                                  "border-transparent bg-light-200/80 dark:border-transparent dark:bg-dark-100/80",
                              )}
                            >
                              <HiOutlinePlusSmall
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                              {t`New list`}
                            </button>
                          )}
                          <div
                            className={twMerge(
                              "min-w-[calc(100vw-18rem)] md:min-w-3",
                              // Room to scroll the last list out from under it.
                              openCardId && "md:min-w-[max(48vw,500px)]",
                            )}
                          />
                        </div>
                      </SortableContext>
                      {/* Portalled so the scroll container's stacking and offsets can't clip or shift it. */}
                      {createPortal(
                        <DragOverlay
                          dropAnimation={activeCard ? undefined : null}
                        >
                          {activeCard ? (
                            <div
                              style={
                                activeWidth ? { width: activeWidth } : undefined
                              }
                            >
                              <CardPreview
                                card={activeCard}
                                cardPrefix={boardData.workspace.cardPrefix}
                                showCardId={
                                  lists.find((list) =>
                                    (
                                      cardsByList[list.publicId] ?? list.cards
                                    ).some(
                                      (card) =>
                                        card.publicId === activeCard.publicId,
                                    ),
                                  )?.showCardId ?? false
                                }
                              />
                            </div>
                          ) : null}
                        </DragOverlay>,
                        document.body,
                      )}
                    </DndContext>
                  )}
                </>
              ) : null}
            </div>
          )}
        </CardContextMenu>
        {openCardId && (
          <CardPanel
            cardPublicId={openCardId}
            isTemplate={isTemplate}
            pageHref={getCardHref(openCardId)}
            onClose={closeCard}
          />
        )}
        {renderModalContent()}
      </div>
    </>
  );
}
