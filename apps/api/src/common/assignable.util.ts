import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";

import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { getBoardAgents } from "@kan/server/utils/agents";
import { filterBoardAssignable } from "@kan/server/utils/permissions";

import { db } from "./session.util.js";

interface Board {
  id: number;
  workspaceId: number;
  type: string;
}

/** Fork addition. Refuses any agent this user may not assign on the board. */
export async function assignableAgentIds(
  userId: string,
  board: Board,
  agentPublicIds: string[],
) {
  if (!agentPublicIds.length) return [];
  const agents = await getBoardAgents(db, userId, board);
  return [...new Set(agentPublicIds)].map((publicId) => {
    const agent = agents.find((found) => found.publicId === publicId);
    if (!agent)
      throw new NotFoundException(
        `Agent with public ID ${publicId} not found on this board`,
      );
    if (agent.status === "paused")
      throw new BadRequestException(
        `Paused agents cannot be assigned to cards`,
      );
    if (agent.status === "gone")
      throw new BadRequestException(`This agent can't open this board`);
    if (!agent.canAssign)
      throw new ForbiddenException(
        `Only this agent's owner can assign cards to it`,
      );
    return agent.id;
  });
}

/** Fork addition. The same for one person, by their workspace member ID. */
export async function assignableMemberId(board: Board, memberPublicId: string) {
  const [member] = await workspaceRepo.getAllMembersByPublicIds(
    db,
    [memberPublicId],
    board.workspaceId,
  );
  if (!member)
    throw new NotFoundException(
      `Member with public ID ${memberPublicId} not found`,
    );
  const [assignable] = await filterBoardAssignable(db, board, [member]);
  if (!assignable) throw new BadRequestException(`Member is not on this board`);
  if (member.status === "paused")
    throw new BadRequestException(`Paused members cannot be assigned to cards`);
  return member.id;
}
