import type { dbClient } from "@kan/db/client";
import { agentActingAs } from "@kan/db/agent-context";
import * as agentRepo from "@kan/db/repository/agent.repo";

import { createAvatarUrlResolver } from "./avatarUrls";
import { hasBoardAccess, hasPermission } from "./permissions";

/**
 * Fork addition. The agents this user may know of on a board: their own, those
 * others let them assign, and any already on one of its cards. Someone else's
 * agent stays out of sight until then.
 *
 * "In person" is what counts for the owner. An agent that asks is not its
 * owner: it may take cards itself, but it hands them to another agent only if
 * that one is open to others. Otherwise one kept to a few boards could have
 * work done by one that reaches everything.
 */
export async function getBoardAgents(
  db: dbClient,
  userId: string,
  board: { id: number; workspaceId: number; type: string },
) {
  const asking = agentActingAs(userId);
  const resolveAvatarUrl = createAvatarUrlResolver();

  const visible = (await agentRepo.getForBoard(db, board)).flatMap((agent) => {
    const isOwn = agent.userId === userId;
    const mayAssign =
      agent.othersCanAssign || (asking ? asking.agentId === agent.id : isOwn);
    if (!agent.hasCards && !mayAssign) return [];

    const status =
      agent.deletedAt || !agent.canOpen
        ? ("gone" as const)
        : agent.pausedAt
          ? ("paused" as const)
          : ("active" as const);
    return [
      {
        id: agent.id,
        publicId: agent.publicId,
        name: agent.name,
        tools: agent.tools,
        image: agent.image,
        ownerName: agent.ownerName,
        isOwn,
        status,
        canAssign: mayAssign && status === "active",
        isAssigned: agent.hasActiveCards,
      },
    ];
  });

  return Promise.all(
    visible
      .sort((a, b) => Number(b.isOwn) - Number(a.isOwn))
      .map(async (agent) => ({
        ...agent,
        image: agent.image && (await resolveAvatarUrl(agent.image)),
      })),
  );
}

/** The cards assigned to the agent that asks, where it can still open them. */
export async function getAssignedCards(db: dbClient, userId: string) {
  const agent = agentActingAs(userId);
  if (!agent) return [];

  const cards = await agentRepo.getAssignedCards(db, agent.agentId);
  const boards = new Map(cards.map(({ board }) => [board.id, board]));
  const open = new Set<number>();
  await Promise.all(
    [...boards.values()].map(async (board) => {
      if (
        (await hasPermission(db, userId, board.workspaceId, "card:view")) &&
        (await hasBoardAccess(db, userId, board))
      )
        open.add(board.id);
    }),
  );
  return cards.filter(({ board }) => open.has(board.id));
}
