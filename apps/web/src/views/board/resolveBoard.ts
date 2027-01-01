import type { getBoard } from "@kan/api-client/hooks";

import type { BoardDetail } from "~/utils/boardCache";

const pick = <T>(byId: Map<string, T>, ids: string[]) =>
  ids.flatMap((id) => byId.get(id) ?? []);

// Cards only carry label, member and agent IDs; this puts the objects back for rendering.
// A list that doesn't show what is done has no done cards here.
export const resolveBoard = (board: BoardDetail) => {
  const labels = new Map(board.labels.map((label) => [label.publicId, label]));
  const members = new Map(
    [...board.workspace.members, ...board.members].map((member) => [
      member.publicId,
      member,
    ]),
  );
  const agents = new Map(board.agents.map((agent) => [agent.publicId, agent]));
  return {
    ...board,
    lists: board.lists.map((list) => ({
      ...list,
      cards: list.cards.map((card) => ({
        ...card,
        completedAt: list.showDone ? card.completedAt : null,
        labels: pick(labels, card.labelPublicIds),
        members: pick(members, card.memberPublicIds),
        agents: pick(agents, card.agentPublicIds),
      })),
    })),
  };
};

export type ResolvedBoard = ReturnType<typeof resolveBoard>;

/** The board without the cards that are marked done. */
export const withoutDone = (board: ResolvedBoard): ResolvedBoard => ({
  ...board,
  lists: board.lists.map((list) => ({
    ...list,
    cards: list.cards.filter((card) => !card.completedAt),
  })),
});

// Module-level so React Query only reruns it when the data changes.
export const selectResolvedBoard = (
  res: Awaited<ReturnType<typeof getBoard>>,
) => resolveBoard(res.data);
