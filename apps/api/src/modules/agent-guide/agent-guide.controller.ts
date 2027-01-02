import { Body, Get, Param, Put, Query } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { AgentGuideService } from "./agent-guide.service.js";
import {
  AgentGuideResponseDto,
  AgentOrientationQueryDto,
  AgentOrientationResponseDto,
  AgentWorkspacesOfQueryDto,
  AgentWorkspacesOfResponseDto,
  SaveAgentGuideDto,
  WidgetGuideQueryDto,
  WidgetGuideResponseDto,
} from "./dto/agent-guide.dto.js";
import { writeWidgetGuide } from "./widget-guide.js";

@AuthenticatedController("Agents", "workspaces/:workspacePublicId/agent-guide")
@ApiParam({ name: "workspacePublicId" })
export class WorkspaceAgentGuideController {
  constructor(private readonly agentGuideService: AgentGuideService) {}

  @Get()
  @ApiOperation({
    operationId: "getWorkspaceAgentGuide",
    summary: "Get a workspace's guide for agents",
  })
  @ZodResponse({ status: 200, type: AgentGuideResponseDto })
  async get(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
  ) {
    return this.agentGuideService.getForWorkspace({
      workspacePublicId,
      userId: user.id,
    });
  }

  @Put()
  @ApiOperation({
    operationId: "saveWorkspaceAgentGuide",
    summary: "Save a workspace's guide for agents",
  })
  @ZodResponse({ status: 200, type: AgentGuideResponseDto })
  async save(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
    @Body() input: SaveAgentGuideDto,
  ) {
    return this.agentGuideService.saveForWorkspace({
      workspacePublicId,
      content: input.content,
      userId: user.id,
    });
  }
}

@AuthenticatedController("Agents", "agents")
export class AgentGuideController {
  constructor(private readonly agentGuideService: AgentGuideService) {}

  @Get("orientation")
  @ApiOperation({
    operationId: "getAgentOrientation",
    summary: "What an agent should read before working a board",
  })
  @ZodResponse({ status: 200, type: AgentOrientationResponseDto })
  async orientation(
    @CurrentUser() user: User,
    @Query() query: AgentOrientationQueryDto,
  ) {
    return this.agentGuideService.orientation({
      userId: user.id,
      workspace: query.workspace,
    });
  }

  @Get("widgets")
  @ApiOperation({
    operationId: "getWidgetGuide",
    summary: "What can be on a page besides text, and how to put it there",
  })
  @ZodResponse({ status: 200, type: WidgetGuideResponseDto })
  widgets(@Query() query: WidgetGuideQueryDto) {
    return { text: writeWidgetGuide(query.type) };
  }

  @Get("workspaces-of")
  @ApiOperation({
    operationId: "getWorkspacesOf",
    summary: "Which workspaces some cards, lists or boards are in",
  })
  @ZodResponse({ status: 200, type: AgentWorkspacesOfResponseDto })
  async workspacesOf(
    @CurrentUser() user: User,
    @Query() query: AgentWorkspacesOfQueryDto,
  ) {
    return this.agentGuideService.workspacesOf({
      userId: user.id,
      publicIds: query.ids.split(","),
    });
  }

  @Get("instructions")
  @ApiOperation({
    operationId: "getMyAgentInstructions",
    summary: "Get your own instructions for your agents",
  })
  @ZodResponse({ status: 200, type: AgentGuideResponseDto })
  async getInstructions(@CurrentUser() user: User) {
    return this.agentGuideService.getForUser(user.id);
  }

  @Put("instructions")
  @ApiOperation({
    operationId: "saveMyAgentInstructions",
    summary: "Save your own instructions for your agents",
  })
  @ZodResponse({ status: 200, type: AgentGuideResponseDto })
  async saveInstructions(
    @CurrentUser() user: User,
    @Body() input: SaveAgentGuideDto,
  ) {
    return this.agentGuideService.saveForUser({
      content: input.content,
      userId: user.id,
    });
  }
}
