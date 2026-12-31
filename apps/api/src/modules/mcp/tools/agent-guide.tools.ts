import { UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import { AgentGuideService } from "../../agent-guide/agent-guide.service.js";
import { AgentOrientationResponseDto } from "../../agent-guide/dto/agent-guide.dto.js";
import { AgentService } from "../../agent/agent.service.js";
import {
  AssignedCardsResponseDto,
  BoardAgentsResponseDto,
} from "../../agent/dto/agent.dto.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { boardPublicId } from "./public-ids.js";

const OrientationArgs = z.object({
  workspace: z
    .string()
    .optional()
    .describe(
      "The workspace you are about to work in, by public ID, slug or name. Leave out to see which ones you can reach.",
    ),
});

@UseFilters(McpExceptionFilter)
@McpController()
export class AgentGuideTools {
  constructor(
    private readonly agentGuideService: AgentGuideService,
    private readonly agentService: AgentService,
  ) {}

  @Tool({
    name: "get_agent_orientation",
    description:
      "Read this first. The rules for working in Kan, and for a workspace, what its boards and lists mean and what you may not do. Call it with the workspace before you change anything there.",
    parameters: OrientationArgs,
  })
  @McpResponse(AgentOrientationResponseDto)
  async getAgentOrientation(
    @Payload() args: z.infer<typeof OrientationArgs>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.agentGuideService.orientation({
      userId: user.id,
      workspace: args.workspace,
    });
  }

  @Tool({
    name: "list_assigned_cards",
    description:
      "List the cards assigned to you, newest first, with who assigned each. Only for agents with a key of their own.",
    parameters: z.object({}),
  })
  @McpResponse(AssignedCardsResponseDto)
  async listAssignedCards(
    @Payload() _args: object,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    return this.agentService.assignedCards(requireMcpUser(rawRequest).id);
  }

  @Tool({
    name: "list_board_agents",
    description:
      "List the agents you can see on a board and whether you may assign cards to them (canAssign).",
    parameters: z.object({ boardPublicId }),
  })
  @McpResponse(BoardAgentsResponseDto)
  async listBoardAgents(
    @Payload() args: { boardPublicId: string },
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.agentService.onBoard(user.id, args.boardPublicId);
  }
}
