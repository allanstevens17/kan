import type { QueryClient } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";

import type {
  BoardDetailDtoOutput,
  getBoard,
  GetBoardParams,
  getBoards,
} from "@kan/api-client/hooks";
import { getGetBoardQueryKey } from "@kan/api-client/hooks";

export type BoardDetail = BoardDetailDtoOutput;
export type BoardQueryParams = GetBoardParams & { boardPublicId: string };

type BoardResponse = Awaited<ReturnType<typeof getBoard>>;
type BoardListResponse = Awaited<ReturnType<typeof getBoards>>;

export const boardQueryKey = ({ boardPublicId, ...params }: BoardQueryParams) =>
  getGetBoardQueryKey(boardPublicId, params);

// Every cached variant (filters, card view, archived cards) of one board, or of all boards.
const boardPrefix = (boardPublicId?: string) => ({
  predicate: (query: { queryKey: readonly unknown[] }) => {
    const [url] = query.queryKey;
    if (typeof url !== "string") return false;
    const board = /^\/boards\/([^/]+)(\/archived-cards)?$/.exec(url)?.[1];
    return boardPublicId ? board === boardPublicId : !!board;
  },
});

const boardLists = {
  predicate: (query: { queryKey: readonly unknown[] }) =>
    typeof query.queryKey[0] === "string" &&
    /^\/workspaces\/[^/]+\/boards$/.test(query.queryKey[0]),
};

// Fork addition: change a board, or all of them, in every cached copy (each
// filter and card view is cached separately).
export const patchCachedBoards = (
  queryClient: QueryClient,
  change: (board: BoardDetail) => BoardDetail,
  boardPublicId?: string,
) =>
  queryClient.setQueriesData<BoardResponse | { data?: undefined }>(
    boardPrefix(boardPublicId),
    // A board's archived cards are found too. They come in pages and have no
    // `data`, so they stay as they are.
    (old) =>
      old?.data && Array.isArray(old.data.lists)
        ? { ...old, data: change(old.data) }
        : old,
  );

export function useBoardCache() {
  const queryClient = useQueryClient();

  const patchBoards = (
    change: (board: BoardDetail) => BoardDetail,
    boardPublicId?: string,
  ) => patchCachedBoards(queryClient, change, boardPublicId);

  return {
    getData: (params: BoardQueryParams) =>
      queryClient.getQueryData<BoardResponse>(boardQueryKey(params))?.data,

    setData: (
      params: BoardQueryParams,
      next:
        | BoardDetail
        | undefined
        | ((old: BoardDetail | undefined) => BoardDetail | undefined),
    ) =>
      queryClient.setQueryData<BoardResponse>(boardQueryKey(params), (old) => {
        if (!old) return old;
        const data = typeof next === "function" ? next(old.data) : next;
        return data === undefined ? old : { ...old, data };
      }),

    // Fork addition: change how one list is drawn.
    patchList: (
      listPublicId: string,
      patch: Partial<
        Pick<BoardDetail["lists"][number], "colour" | "showCardId" | "showDone">
      >,
    ) =>
      patchBoards((board) => ({
        ...board,
        lists: board.lists.map((list) =>
          list.publicId === listPublicId ? { ...list, ...patch } : list,
        ),
      })),

    // Fork addition: show a change to an open card on the board beside it.
    patchCard: (
      cardPublicId: string,
      patch: Partial<BoardDetail["lists"][number]["cards"][number]>,
    ) =>
      patchBoards((board) => ({
        ...board,
        lists: board.lists.map((list) => ({
          ...list,
          cards: list.cards.map((card) =>
            card.publicId === cardPublicId ? { ...card, ...patch } : card,
          ),
        })),
      })),

    // Fork addition: change what one board is drawn on.
    patchBoard: (
      boardPublicId: string,
      patch: Pick<BoardDetail, "background">,
    ) => {
      patchBoards((board) => ({ ...board, ...patch }), boardPublicId);
      // The list of boards has it too, to show it before the board loads.
      queryClient.setQueriesData<BoardListResponse>(
        boardLists,
        (old) =>
          old && {
            ...old,
            data: {
              ...old.data,
              results: old.data.results.map((board) =>
                board.publicId === boardPublicId
                  ? { ...board, ...patch }
                  : board,
              ),
            },
          },
      );
    },

    // Fork addition: the row of tabs, as a change to it returns it.
    patchTabs: (boardPublicId: string, tabs: BoardDetail["tabs"]) =>
      patchBoards((board) => ({ ...board, tabs }), boardPublicId),

    cancel: (boardPublicId?: string) =>
      queryClient.cancelQueries(boardPrefix(boardPublicId)),

    invalidate: (boardPublicId?: string) =>
      queryClient.invalidateQueries(boardPrefix(boardPublicId)),

    refetch: (boardPublicId?: string) =>
      queryClient.refetchQueries(boardPrefix(boardPublicId)),

    invalidateLists: () => queryClient.invalidateQueries(boardLists),

    refetchLists: () => queryClient.refetchQueries(boardLists),
  };
}
