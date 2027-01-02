import { Body, Get, Param, Post } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import {
  MovePageToPagesDto,
  PagePlaceDto,
  PagesAreaDto,
} from "./dto/pages-area.dto.js";
import { PagesAreaService } from "./pages-area.service.js";

@AuthenticatedController("Pages", "workspaces/:workspacePublicId/pages")
@ApiParam({ name: "workspacePublicId" })
export class PagesAreaController {
  constructor(private readonly pagesAreaService: PagesAreaService) {}

  @Get()
  @ApiOperation({
    operationId: "getPagesArea",
    summary: "Open a workspace's Pages area, and list its tree of pages",
  })
  @ZodResponse({ status: 200, type: PagesAreaDto })
  async open(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
  ) {
    return this.pagesAreaService.open({ workspacePublicId, userId: user.id });
  }
}

@AuthenticatedController("Pages", "pages/:pagePublicId")
@ApiParam({ name: "pagePublicId" })
export class PagePlaceController {
  constructor(private readonly pagesAreaService: PagesAreaService) {}

  @Get("place")
  @ApiOperation({
    operationId: "getPagePlace",
    summary: "Find the board or Pages area a page is in now",
  })
  @ZodResponse({ status: 200, type: PagePlaceDto })
  async place(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
  ) {
    return this.pagesAreaService.getPlace({ pagePublicId, userId: user.id });
  }

  @Post("move-to-pages")
  @ApiOperation({
    operationId: "movePageToPages",
    summary:
      "Move a page from its board to the workspace's Pages area. It keeps its ID, history, comments and questions, and everyone in the workspace can read it there",
  })
  @ZodResponse({ status: 201, type: PagePlaceDto })
  async move(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Body() input: MovePageToPagesDto,
  ) {
    return this.pagesAreaService.movePage({
      ...input,
      pagePublicId,
      userId: user.id,
    });
  }
}
