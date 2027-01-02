import { Get, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import {
  ForYouCountsDto,
  ForYouDto,
  ForYouPeopleDto,
  ForYouQueryDto,
  ForYouTasksDto,
  ForYouTimeQueryDto,
} from "./dto/for-you.dto.js";
import { ForYouService } from "./for-you.service.js";

@AuthenticatedController("For you", "workspaces/:workspacePublicId/for-you")
@ApiParam({ name: "workspacePublicId" })
export class WorkspaceForYouController {
  constructor(private readonly forYouService: ForYouService) {}

  @Get()
  @ApiOperation({
    operationId: "getForYou",
    summary: "Open your For you area in a workspace, or a member's as an admin",
  })
  @ZodResponse({ status: 200, type: ForYouDto })
  async open(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
    @Query() query: ForYouQueryDto,
  ) {
    return this.forYouService.open({
      workspacePublicId,
      memberPublicId: query.member,
      userId: user.id,
    });
  }

  @Get("people")
  @ApiOperation({
    operationId: "getForYouPeople",
    summary: "List whose For you areas you can open in a workspace",
  })
  @ZodResponse({ status: 200, type: ForYouPeopleDto })
  async people(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
  ) {
    return this.forYouService.getPeople({ workspacePublicId, userId: user.id });
  }
}

@AuthenticatedController("For you", "for-you")
export class ForYouController {
  constructor(private readonly forYouService: ForYouService) {}

  @Get("counts")
  @ApiOperation({
    operationId: "getForYouCounts",
    summary: "Count what needs you now in each of your workspaces",
  })
  @ZodResponse({ status: 200, type: ForYouCountsDto })
  async counts(@CurrentUser() user: User, @Query() query: ForYouTimeQueryDto) {
    return this.forYouService.getCounts({
      timeZone: query.timeZone,
      userId: user.id,
    });
  }

  @Get(":boardPublicId/tasks")
  @ApiOperation({
    operationId: "getForYouTasks",
    summary: "List what has someone's name on it, and pages that wait for them",
  })
  @ApiParam({ name: "boardPublicId" })
  @ZodResponse({ status: 200, type: ForYouTasksDto })
  async tasks(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Query() query: ForYouTimeQueryDto,
  ) {
    return this.forYouService.getTasks({
      boardPublicId,
      timeZone: query.timeZone,
      userId: user.id,
    });
  }
}
