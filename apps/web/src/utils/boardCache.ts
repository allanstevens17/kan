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

export function useBoardCache() {
  const queryClient = useQueryClient();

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

    // Fork addition: change how one list is drawn in every cached copy of its
    // board (each filter and card view is cached separately).
    patchList: (
      listPublicId: string,
      patch: Partial<
        Pick<BoardDetail["lists"][number], "colour" | "showCardId" | "showDone">
      >,
    ) =>
      queryClient.setQueriesData<BoardResponse>(boardPrefix(), (old) => {
        const lists = old?.data.lists;
        if (!old || !Array.isArray(lists)) return old;
        if (!lists.some((list) => list.publicId === listPublicId)) return old;
        return {
          ...old,
          data: {
            ...old.data,
            lists: lists.map((list) =>
              list.publicId === listPublicId ? { ...list, ...patch } : list,
            ),
          },
        };
      }),

    // Fork addition: show a change to an open card on the board beside it.
    patchCard: (
      cardPublicId: string,
      patch: Partial<BoardDetail["lists"][number]["cards"][number]>,
    ) =>
      queryClient.setQueriesData<BoardResponse>(boardPrefix(), (old) =>
        old && Array.isArray(old.data.lists)
          ? {
              ...old,
              data: {
                ...old.data,
                lists: old.data.lists.map((list) => ({
                  ...list,
                  cards: list.cards.map((card) =>
                    card.publicId === cardPublicId
                      ? { ...card, ...patch }
                      : card,
                  ),
                })),
              },
            }
          : old,
      ),

    // Fork addition: change what one board is drawn on in every cached copy.
    patchBoard: (
      boardPublicId: string,
      patch: Pick<BoardDetail, "background">,
    ) => {
      queryClient.setQueriesData<BoardResponse>(
        boardPrefix(boardPublicId),
        (old) =>
          // The archived cards share this prefix and aren't a board.
          old && Array.isArray(old.data.lists)
            ? { ...old, data: { ...old.data, ...patch } }
            : old,
      );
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
