import { Body, Delete, Get, Param, Post, Put } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { NoContent } from "../../common/decorators/no-content.decorator.js";
import {
  MyUpkeepDto,
  SaveUpkeepDto,
  UpkeepDto,
} from "./dto/page-upkeep.dto.js";
import { PageUpkeepService } from "./page-upkeep.service.js";

@AuthenticatedController("Pages", "pages/:pagePublicId/upkeep")
@ApiParam({ name: "pagePublicId" })
export class PageUpkeepController {
  constructor(private readonly service: PageUpkeepService) {}

  @Put()
  @ApiOperation({
    operationId: "saveUpkeep",
    summary: "Say how often you bring a page up to date. Only for agents",
  })
  @ZodResponse({ status: 200, type: UpkeepDto })
  async save(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Body() body: SaveUpkeepDto,
  ) {
    return this.service.keep({ ...body, pagePublicId, userId: user.id });
  }

  @Post("done")
  @ApiOperation({
    operationId: "markUpkeepDone",
    summary:
      "Say a page you keep up is still right, when there is nothing to save",
  })
  @ZodResponse({ status: 201, type: UpkeepDto })
  async done(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
  ) {
    return this.service.markDone({ pagePublicId, userId: user.id });
  }

  @Delete()
  @ApiOperation({
    operationId: "stopUpkeep",
    summary: "Stop having a page brought up to date",
  })
  @NoContent()
  async stop(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
  ): Promise<void> {
    await this.service.stop({ pagePublicId, userId: user.id });
  }
}

@AuthenticatedController("Pages", "upkeep")
export class MyUpkeepController {
  constructor(private readonly service: PageUpkeepService) {}

  @Get()
  @ApiOperation({
    operationId: "getMyUpkeep",
    summary: "List the pages you keep up to date, for agents",
  })
  @ZodResponse({ status: 200, type: MyUpkeepDto })
  async mine(@CurrentUser() user: User) {
    return this.service.getMine(user.id);
  }
}
