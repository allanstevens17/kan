import type { Request } from "express";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
} from "@nestjs/common";
import { ApiOperation, ApiParam, ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import {
  ApiRawUpload,
  readUploadHeaders,
} from "../../common/raw-upload.util.js";
import { maxAvatarBytes } from "../../common/store-avatar.util.js";
import { AgentService } from "./agent.service.js";
import {
  AgentResponseDto,
  AgentSetupResponseDto,
  AssignedCardsResponseDto,
  BoardAgentsResponseDto,
  ConnectAgentToolDto,
  CreateAgentDto,
  FinishAgentSetupDto,
  FinishAgentSetupResponseDto,
  PauseAgentDto,
  SuccessResponseDto,
  UpdateAgentDto,
} from "./dto/agent.dto.js";

@AuthenticatedController("Agents", "agents")
export class AgentController {
  constructor(private readonly agentService: AgentService) {}

  @Get()
  @ApiOperation({ operationId: "getAgents", summary: "Get your agents" })
  @ZodResponse({ status: 200, type: [AgentResponseDto] })
  async all(@CurrentUser() user: User) {
    return this.agentService.all(user.id);
  }

  @Post()
  @ApiOperation({
    operationId: "createAgent",
    summary: "Add an agent, with a setup code for its first tool",
  })
  @ZodResponse({ status: 201, type: AgentSetupResponseDto })
  async create(@CurrentUser() user: User, @Body() input: CreateAgentDto) {
    return this.agentService.create(user.id, input);
  }

  @Get("assigned-cards")
  @ApiOperation({
    operationId: "getAssignedCards",
    summary: "Get the cards assigned to the agent whose key this is",
  })
  @ZodResponse({ status: 200, type: AssignedCardsResponseDto })
  async assignedCards(@CurrentUser() user: User) {
    return this.agentService.assignedCards(user.id);
  }

  @Put(":agentPublicId")
  @ApiOperation({
    operationId: "updateAgent",
    summary: "Change what an agent can reach and do",
  })
  @ZodResponse({ status: 200, type: SuccessResponseDto })
  async update(
    @CurrentUser() user: User,
    @Param("agentPublicId") agentPublicId: string,
    @Body() input: UpdateAgentDto,
  ) {
    return this.agentService.update(user.id, agentPublicId, input);
  }

  @Post(":agentPublicId/pause")
  @HttpCode(200)
  @ApiOperation({
    operationId: "pauseAgent",
    summary: "Pause or resume an agent",
  })
  @ZodResponse({ status: 200, type: SuccessResponseDto })
  async pause(
    @CurrentUser() user: User,
    @Param("agentPublicId") agentPublicId: string,
    @Body() input: PauseAgentDto,
  ) {
    return this.agentService.pause(user.id, agentPublicId, input.paused);
  }

  @Post(":agentPublicId/photo")
  @HttpCode(200)
  @ApiOperation({
    operationId: "uploadAgentPhoto",
    summary: "Upload an agent's photo",
  })
  @ApiRawUpload()
  @ZodResponse({ status: 200, type: SuccessResponseDto })
  async uploadPhoto(
    @CurrentUser() user: User,
    @Param("agentPublicId") agentPublicId: string,
    @Req() req: Request,
  ) {
    const maxBytes = maxAvatarBytes();
    const { filename, contentType } = readUploadHeaders(req, maxBytes);
    return this.agentService.uploadPhoto(user.id, agentPublicId, {
      body: req,
      filename,
      contentType,
      maxBytes,
    });
  }

  @Delete(":agentPublicId/photo")
  @ApiOperation({
    operationId: "removeAgentPhoto",
    summary: "Remove an agent's photo",
  })
  @ZodResponse({ status: 200, type: SuccessResponseDto })
  async removePhoto(
    @CurrentUser() user: User,
    @Param("agentPublicId") agentPublicId: string,
  ) {
    return this.agentService.removePhoto(user.id, agentPublicId);
  }

  @Delete(":agentPublicId")
  @ApiOperation({
    operationId: "deleteAgent",
    summary: "Remove an agent and end its keys",
  })
  @ZodResponse({ status: 200, type: SuccessResponseDto })
  async delete(
    @CurrentUser() user: User,
    @Param("agentPublicId") agentPublicId: string,
  ) {
    return this.agentService.delete(user.id, agentPublicId);
  }

  @Post(":agentPublicId/connections")
  @ApiOperation({
    operationId: "connectAgentTool",
    summary: "Connect another tool to an agent",
  })
  @ZodResponse({ status: 201, type: AgentSetupResponseDto })
  async connect(
    @CurrentUser() user: User,
    @Param("agentPublicId") agentPublicId: string,
    @Body() input: ConnectAgentToolDto,
  ) {
    return this.agentService.connect(user.id, agentPublicId, input.tool);
  }
}

@AuthenticatedController("Agents", "agent-connections")
export class AgentConnectionController {
  constructor(private readonly agentService: AgentService) {}

  @Post(":connectionPublicId/setup")
  @HttpCode(200)
  @ApiOperation({
    operationId: "renewAgentSetup",
    summary: "Get a new setup code for a connected tool",
  })
  @ZodResponse({ status: 200, type: AgentSetupResponseDto })
  async renew(
    @CurrentUser() user: User,
    @Param("connectionPublicId") connectionPublicId: string,
  ) {
    return this.agentService.renew(user.id, connectionPublicId);
  }

  @Delete(":connectionPublicId")
  @ApiOperation({
    operationId: "disconnectAgentTool",
    summary: "Disconnect one tool and end its key",
  })
  @ZodResponse({ status: 200, type: SuccessResponseDto })
  async disconnect(
    @CurrentUser() user: User,
    @Param("connectionPublicId") connectionPublicId: string,
  ) {
    return this.agentService.disconnect(user.id, connectionPublicId);
  }
}

@AuthenticatedController("Agents", "boards/:boardPublicId/agents")
export class BoardAgentController {
  constructor(private readonly agentService: AgentService) {}

  @Get()
  @ApiOperation({
    operationId: "getBoardAgents",
    summary: "Get the agents you can see on a board",
    description:
      "Your own, those others let you assign, and any already assigned to a card on the board.",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: BoardAgentsResponseDto })
  async all(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
  ) {
    return this.agentService.onBoard(user.id, boardPublicId);
  }
}

// Not signed in: the installer has nothing but the code.
@ApiTags("Agents")
@Controller("agent-setup")
export class AgentSetupController {
  constructor(private readonly agentService: AgentService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({
    operationId: "finishAgentSetup",
    summary: "Swap a one-time setup code for an agent's key",
  })
  @ZodResponse({ status: 200, type: FinishAgentSetupResponseDto })
  async finish(@Body() input: FinishAgentSetupDto) {
    return this.agentService.finishSetup(input.code);
  }
}
