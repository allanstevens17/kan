import { createHash, randomBytes } from "node:crypto";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import type { AgentSettings } from "@kan/db/repository/agent.repo";
import type { AgentTool } from "@kan/db/schema";
import { agentActingAs } from "@kan/db/agent-context";
import * as agentRepo from "@kan/db/repository/agent.repo";
import * as boardRepo from "@kan/db/repository/board.repo";
import * as workspaceRepo from "@kan/db/repository/workspace.repo";
import { getAssignedCards, getBoardAgents } from "@kan/server/utils/agents";
import {
  assertBoardAccess,
  assertPermission,
  hasBoardAccess,
} from "@kan/server/utils/permissions";
import { generateAvatarUrl } from "@kan/shared/utils";

import type { UpdateAgentDto } from "./dto/agent.dto.js";
import { assertFound } from "../../common/assert-found.util.js";
import { createAgentKey, db } from "../../common/session.util.js";
import { storeAvatar } from "../../common/store-avatar.util.js";
import { toJson } from "../../common/to-json.util.js";

const SETUP_CODE_LASTS_MS = 60 * 60 * 1000;

const hash = (code: string) => createHash("sha256").update(code).digest("hex");

/** "Bo" in Codex is "bo-codex", and "codex" if it has no name. */
export function profileName(
  agentName: string | null,
  tool: AgentTool,
  taken: string[],
) {
  const slug = (agentName ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
  const base = slug ? `${slug}-${tool}` : tool;
  let name = base;
  for (let n = 2; taken.includes(name); n++) name = `${base}-${n}`;
  return name;
}

@Injectable()
export class AgentService {
  /** Someone's agents are theirs alone, workspace admins included. */
  private agent(userId: string, agentPublicId: string) {
    return assertFound(
      agentRepo.getByPublicId(db, userId, agentPublicId),
      "Agent not found",
    );
  }

  private async memberships(userId: string) {
    const memberships = await workspaceRepo.getAllByUserId(db, userId);
    return new Set(memberships.map(({ workspace }) => workspace.publicId));
  }

  /** Only takes workspaces and boards the owner can open themselves. */
  private async settings(
    userId: string,
    input: UpdateAgentDto,
  ): Promise<AgentSettings> {
    const mine = await this.memberships(userId);
    const workspaces: AgentSettings["workspaces"] = [];
    const boardIds: number[] = [];

    for (const { publicId, access, boardPublicIds } of input.workspaces) {
      const workspace = mine.has(publicId)
        ? await workspaceRepo.getByPublicId(db, publicId)
        : undefined;
      if (!workspace) throw new NotFoundException("Workspace not found");
      if (workspaces.some(({ workspaceId }) => workspaceId === workspace.id))
        throw new BadRequestException("A workspace is listed twice");
      workspaces.push({ workspaceId: workspace.id, access });
      if (access !== "boards") continue;

      // One the owner can no longer open is dropped, so an old choice can't
      // keep the rest from being saved.
      const before = boardIds.length;
      for (const boardPublicId of new Set(boardPublicIds)) {
        const board = await boardRepo.getWorkspaceAndBoardIdByBoardPublicId(
          db,
          boardPublicId,
        );
        if (
          board &&
          !board.deletedAt &&
          board.workspaceId === workspace.id &&
          (await hasBoardAccess(db, userId, board))
        )
          boardIds.push(board.id);
      }
      if (boardIds.length === before)
        throw new NotFoundException("Board not found");
    }

    return {
      name: input.name,
      otherWorkspaces: input.otherWorkspaces,
      canDelete: input.canDelete,
      canManagePeople: input.canManagePeople,
      canManageSettings: input.canManageSettings,
      othersCanAssign: input.othersCanAssign,
      workspaces,
      boardIds,
    };
  }

  async all(userId: string) {
    const [agents, mine] = await Promise.all([
      agentRepo.getAllByUserId(db, userId),
      this.memberships(userId),
    ]);

    const images = await Promise.all(
      agents.map(({ image }) => generateAvatarUrl(image)),
    );

    return agents.map((agent, index) => ({
      publicId: agent.publicId,
      name: agent.name,
      otherWorkspaces: agent.otherWorkspaces,
      workspaces: agent.workspaces
        .filter(({ workspace }) => mine.has(workspace.publicId))
        .map(({ workspace, access }) => ({
          publicId: workspace.publicId,
          access,
          boardPublicIds: agent.boards
            .filter(
              ({ board }) =>
                board.workspaceId === workspace.id && !board.deletedAt,
            )
            .map(({ board }) => board.publicId),
        })),
      canDelete: agent.canDelete,
      canManagePeople: agent.canManagePeople,
      canManageSettings: agent.canManageSettings,
      othersCanAssign: agent.othersCanAssign,
      image: images[index] ?? null,
      paused: !!agent.pausedAt,
      connections: agent.connections.map((connection) => ({
        publicId: connection.publicId,
        tool: connection.tool,
        connected: !!connection.apiKey,
        lastActive: connection.apiKey?.lastRequest?.toISOString() ?? null,
      })),
    }));
  }

  async create(userId: string, input: UpdateAgentDto & { tool: AgentTool }) {
    const settings = await this.settings(userId, input);
    const agent = await agentRepo.create(db, userId, settings);
    return this.connect(userId, agent.publicId, input.tool);
  }

  async update(userId: string, agentPublicId: string, input: UpdateAgentDto) {
    const agent = await this.agent(userId, agentPublicId);
    await agentRepo.update(db, agent.id, await this.settings(userId, input));
    return { success: true };
  }

  async pause(userId: string, agentPublicId: string, paused: boolean) {
    const agent = await this.agent(userId, agentPublicId);
    await agentRepo.setPaused(db, agent.id, paused);
    return { success: true };
  }

  async uploadPhoto(
    userId: string,
    agentPublicId: string,
    file: Omit<Parameters<typeof storeAvatar>[0], "folder">,
  ) {
    const agent = await this.agent(userId, agentPublicId);
    const image = await storeAvatar({
      ...file,
      folder: `${userId}/agents/${agent.publicId}`,
    });
    await agentRepo.setImage(db, agent.id, image);
    return { success: true };
  }

  async removePhoto(userId: string, agentPublicId: string) {
    const agent = await this.agent(userId, agentPublicId);
    await agentRepo.setImage(db, agent.id, null);
    return { success: true };
  }

  /** The agents someone may see on a board, and which they may assign. */
  async onBoard(userId: string, boardPublicId: string) {
    const board = await assertFound(
      boardRepo
        .getWorkspaceAndBoardIdByBoardPublicId(db, boardPublicId)
        .then((found) => (found?.deletedAt ? null : found)),
      "Board not found",
    );
    await assertPermission(db, userId, board.workspaceId, "board:view");
    await assertBoardAccess(db, userId, board);
    return { results: await getBoardAgents(db, userId, board) };
  }

  async assignedCards(userId: string) {
    if (!agentActingAs(userId))
      throw new BadRequestException("Only an agent has cards assigned to it");
    return toJson({ results: await getAssignedCards(db, userId) });
  }

  async delete(userId: string, agentPublicId: string) {
    const agent = await this.agent(userId, agentPublicId);
    await agentRepo.softDelete(db, agent.id);
    return { success: true };
  }

  async connect(userId: string, agentPublicId: string, tool: AgentTool) {
    const agent = await this.agent(userId, agentPublicId);
    const connection = await agentRepo.addConnection(db, {
      agentId: agent.id,
      tool,
      profile: profileName(
        agent.name,
        tool,
        await agentRepo.getProfiles(db, userId),
      ),
    });
    return this.newCode(connection);
  }

  /** Its present key keeps working until the new code is used. */
  async renew(userId: string, connectionPublicId: string) {
    return this.newCode(await this.connection(userId, connectionPublicId));
  }

  async disconnect(userId: string, connectionPublicId: string) {
    const connection = await this.connection(userId, connectionPublicId);
    await agentRepo.removeConnection(db, connection.id);
    return { success: true };
  }

  private connection(userId: string, connectionPublicId: string) {
    return assertFound(
      agentRepo.getConnection(db, userId, connectionPublicId),
      "Connection not found",
    );
  }

  private async newCode(connection: {
    id: number;
    profile: string;
    tool: AgentTool;
  }) {
    const code = `setup_${randomBytes(16).toString("hex")}`;
    await agentRepo.setSetupCode(
      db,
      connection.id,
      hash(code),
      new Date(Date.now() + SETUP_CODE_LASTS_MS),
    );
    return { code, profile: connection.profile, tool: connection.tool };
  }

  /** Swaps a one-time code for the agent's key. The code is the only proof. */
  async finishSetup(code: string) {
    const gone = () =>
      new NotFoundException(
        "This setup code was already used or is too old. Ask for a new setup message.",
      );
    const connection = await agentRepo.claimSetupCode(db, hash(code));
    if (!connection) throw gone();

    const { id, key } = await createAgentKey(
      connection.agent.userId,
      connection.profile,
    );
    if (!(await agentRepo.setApiKey(db, connection.id, id))) throw gone();
    return { key, profile: connection.profile, tool: connection.tool };
  }
}
