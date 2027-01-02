import { Body, Delete, Get, Param, Patch, Post, Put } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { NoContent } from "../../common/decorators/no-content.decorator.js";
import { BoardTabService } from "./board-tab.service.js";
import {
  BoardTabsDto,
  ChangeWidgetDto,
  CreatePageDto,
  PageCommentDetailDto,
  PageCommentDto,
  PageCommentsDto,
  PageDto,
  PageVersionDto,
  PageVersionsDto,
  RemovedBoardTabsDto,
  SavePageDto,
  UpdateBoardTabDto,
  WidgetChangedDto,
} from "./dto/board-tab.dto.js";

@AuthenticatedController("Boards", "boards/:boardPublicId")
@ApiParam({ name: "boardPublicId" })
export class BoardTabController {
  constructor(private readonly boardTabService: BoardTabService) {}

  @Get("tabs")
  @ApiOperation({
    operationId: "getBoardTabs",
    summary: "List a board's tabs",
  })
  @ZodResponse({ status: 200, type: BoardTabsDto })
  async tabs(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
  ) {
    return this.boardTabService.getTabs({ boardPublicId, userId: user.id });
  }

  @Get("removed-tabs")
  @ApiOperation({
    operationId: "getRemovedBoardTabs",
    summary: "List pages that were removed from a board",
  })
  @ZodResponse({ status: 200, type: RemovedBoardTabsDto })
  async removedTabs(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
  ) {
    return this.boardTabService.getRemovedTabs({
      boardPublicId,
      userId: user.id,
    });
  }

  @Delete("removed-tabs/:pagePublicId")
  @ApiOperation({
    operationId: "deleteRemovedPage",
    summary:
      "Delete a removed page for good, with its history and comments. It can't be brought back",
  })
  @ApiParam({ name: "pagePublicId" })
  @NoContent()
  async deleteRemovedPage(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Param("pagePublicId") pagePublicId: string,
  ) {
    await this.boardTabService.deleteRemovedPage({
      boardPublicId,
      pagePublicId,
      userId: user.id,
    });
  }

  @Post("pages")
  @ApiOperation({
    operationId: "createPage",
    summary: "Add a page to a board's tabs",
  })
  @ZodResponse({ status: 201, type: PageDto })
  async createPage(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Body() input: CreatePageDto,
  ) {
    return this.boardTabService.createPage({
      ...input,
      boardPublicId,
      userId: user.id,
    });
  }

  @Patch("tabs/:tab")
  @ApiOperation({
    operationId: "updateBoardTab",
    summary: "Change a tab: its name, place, width or who sees it",
  })
  @ApiParam({ name: "tab" })
  @ZodResponse({ status: 200, type: BoardTabsDto })
  async updateTab(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Param("tab") tab: string,
    @Body() input: UpdateBoardTabDto,
  ) {
    return this.boardTabService.updateTab({
      ...input,
      boardPublicId,
      tab,
      userId: user.id,
    });
  }

  @Delete("tabs/:tab")
  @ApiOperation({
    operationId: "removeBoardTab",
    summary: "Remove a page from a board. It can be brought back",
  })
  @ApiParam({ name: "tab" })
  @ZodResponse({ status: 200, type: BoardTabsDto })
  async removeTab(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Param("tab") tab: string,
  ) {
    return this.boardTabService.removeTab({
      boardPublicId,
      tab,
      userId: user.id,
    });
  }

  @Post("tabs/:tab/restore")
  @ApiOperation({
    operationId: "restoreBoardTab",
    summary: "Bring a removed page back",
  })
  @ApiParam({ name: "tab" })
  @ZodResponse({ status: 201, type: BoardTabsDto })
  async restoreTab(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Param("tab") tab: string,
  ) {
    return this.boardTabService.restoreTab({
      boardPublicId,
      tab,
      userId: user.id,
    });
  }
}

@AuthenticatedController("Pages", "pages/:pagePublicId")
@ApiParam({ name: "pagePublicId" })
export class PageController {
  constructor(private readonly boardTabService: BoardTabService) {}

  @Get()
  @ApiOperation({ operationId: "getPage", summary: "Get a page" })
  @ZodResponse({ status: 200, type: PageDto })
  async get(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
  ) {
    return this.boardTabService.getPage({ pagePublicId, userId: user.id });
  }

  @Put()
  @ApiOperation({ operationId: "savePage", summary: "Save a page's text" })
  @ZodResponse({ status: 200, type: PageDto })
  async save(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Body() input: SavePageDto,
  ) {
    return this.boardTabService.savePage({
      ...input,
      pagePublicId,
      userId: user.id,
    });
  }

  @Patch("widgets/:name")
  @ApiOperation({
    operationId: "changePageWidget",
    summary: "Change one widget on a page, by its name, and nothing else",
  })
  @ApiParam({ name: "name" })
  @ZodResponse({ status: 200, type: WidgetChangedDto })
  async changeWidget(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Param("name") name: string,
    @Body() input: ChangeWidgetDto,
  ) {
    return this.boardTabService.changeWidget({
      change: input.change,
      pagePublicId,
      name,
      userId: user.id,
    });
  }

  @Get("versions")
  @ApiOperation({
    operationId: "getPageVersions",
    summary: "List a page's saved versions",
  })
  @ZodResponse({ status: 200, type: PageVersionsDto })
  async versions(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
  ) {
    return this.boardTabService.getPageVersions({
      pagePublicId,
      userId: user.id,
    });
  }

  @Get("versions/:versionPublicId")
  @ApiOperation({
    operationId: "getPageVersion",
    summary: "Get a saved version of a page",
  })
  @ZodResponse({ status: 200, type: PageVersionDto })
  async version(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Param("versionPublicId") versionPublicId: string,
  ) {
    return this.boardTabService.getPageVersion({
      pagePublicId,
      versionPublicId,
      userId: user.id,
    });
  }

  @Post("versions/:versionPublicId/restore")
  @ApiOperation({
    operationId: "restorePageVersion",
    summary: "Go back to a saved version of a page",
  })
  @ZodResponse({ status: 201, type: PageDto })
  async restoreVersion(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Param("versionPublicId") versionPublicId: string,
  ) {
    return this.boardTabService.restorePageVersion({
      pagePublicId,
      versionPublicId,
      userId: user.id,
    });
  }

  @Get("comments")
  @ApiOperation({
    operationId: "getPageComments",
    summary: "List the comments on a page",
  })
  @ZodResponse({ status: 200, type: PageCommentsDto })
  async comments(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
  ) {
    return this.boardTabService.getComments({ pagePublicId, userId: user.id });
  }

  @Post("comments")
  @ApiOperation({
    operationId: "addPageComment",
    summary: "Add a comment to a page",
  })
  @ZodResponse({ status: 201, type: PageCommentDetailDto })
  async addComment(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Body() input: PageCommentDto,
  ) {
    return this.boardTabService.addComment({
      ...input,
      pagePublicId,
      userId: user.id,
    });
  }

  @Patch("comments/:commentPublicId")
  @ApiOperation({
    operationId: "updatePageComment",
    summary: "Update a comment on a page",
  })
  @ApiParam({ name: "commentPublicId" })
  @ZodResponse({ status: 200, type: PageCommentDetailDto })
  async updateComment(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Param("commentPublicId") commentPublicId: string,
    @Body() input: PageCommentDto,
  ) {
    return this.boardTabService.updateComment({
      ...input,
      pagePublicId,
      commentPublicId,
      userId: user.id,
    });
  }

  @Delete("comments/:commentPublicId")
  @ApiOperation({
    operationId: "deletePageComment",
    summary: "Delete a comment on a page",
  })
  @ApiParam({ name: "commentPublicId" })
  @NoContent()
  async deleteComment(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Param("commentPublicId") commentPublicId: string,
  ) {
    await this.boardTabService.deleteComment({
      pagePublicId,
      commentPublicId,
      userId: user.id,
    });
  }
}
