// Fork addition: choosing what a board is drawn on. Setting it is part of
// updating the board (PATCH /boards/:boardPublicId).
import type { Request } from "express";
import { Delete, Get, Param, Post, Query, Req } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { NoContent } from "../../common/decorators/no-content.decorator.js";
import {
  ApiRawUpload,
  readUploadHeaders,
} from "../../common/raw-upload.util.js";
import { BoardBackgroundService } from "./board-background.service.js";
import {
  BackgroundImageDto,
  BackgroundImagesDto,
  BackgroundPhotosDto,
  BackgroundPhotosQueryDto,
} from "./dto/board-background.dto.js";

const MAX_BACKGROUND_BYTES = 10 * 1024 * 1024;

@AuthenticatedController("Boards", "boards/:boardPublicId/backgrounds")
@ApiParam({ name: "boardPublicId" })
export class BoardBackgroundController {
  constructor(private readonly backgroundService: BoardBackgroundService) {}

  @Get()
  @ApiOperation({
    operationId: "getBackgroundImages",
    summary: "List the background images uploaded to a board's workspace",
  })
  @ZodResponse({ status: 200, type: BackgroundImagesDto })
  async images(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
  ) {
    return {
      results: await this.backgroundService.images({
        boardPublicId,
        userId: user.id,
      }),
    };
  }

  @Post()
  @ApiOperation({
    operationId: "uploadBackgroundImage",
    summary: "Upload a background image to a board's workspace",
  })
  @ApiRawUpload()
  @ZodResponse({ status: 201, type: BackgroundImageDto })
  async upload(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Req() req: Request,
  ) {
    const { size, contentType } = readUploadHeaders(req, MAX_BACKGROUND_BYTES);
    return this.backgroundService.upload({
      boardPublicId,
      body: req,
      size,
      contentType,
      userId: user.id,
    });
  }

  @Delete(":imagePublicId")
  @ApiOperation({
    operationId: "removeBackgroundImage",
    summary: "Take a background image out of a board's workspace",
  })
  @ApiParam({ name: "imagePublicId" })
  @NoContent()
  async removeImage(
    @CurrentUser() user: User,
    @Param("boardPublicId") boardPublicId: string,
    @Param("imagePublicId") imagePublicId: string,
  ) {
    await this.backgroundService.removeImage({
      boardPublicId,
      imagePublicId,
      userId: user.id,
    });
  }
}

@AuthenticatedController("Boards", "background-photos")
export class BackgroundPhotoController {
  constructor(private readonly backgroundService: BoardBackgroundService) {}

  @Get()
  @ApiOperation({
    operationId: "getBackgroundPhotos",
    summary: "Find Unsplash photos to use behind a board",
  })
  @ZodResponse({ status: 200, type: BackgroundPhotosDto })
  async photos(@Query() query: BackgroundPhotosQueryDto) {
    return this.backgroundService.photos(query);
  }
}
