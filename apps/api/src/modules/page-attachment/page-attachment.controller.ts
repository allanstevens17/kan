import type { Request } from "express";
import { Delete, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { NoContent } from "../../common/decorators/no-content.decorator.js";
import { InPersonGuard } from "../../common/guards/in-person.guard.js";
import {
  ApiRawUpload,
  readUploadHeaders,
} from "../../common/raw-upload.util.js";
import { MAX_ATTACHMENT_BYTES } from "../attachment/attachment.controller.js";
import {
  PageAttachmentDto,
  PageAttachmentsDto,
  PageAttachmentTextDto,
} from "./dto/page-attachment.dto.js";
import { PageAttachmentService } from "./page-attachment.service.js";

@AuthenticatedController("Pages", "pages/:pagePublicId/attachments")
@ApiParam({ name: "pagePublicId" })
export class PageAttachmentController {
  constructor(private readonly service: PageAttachmentService) {}

  @Get()
  @ApiOperation({
    operationId: "getPageAttachments",
    summary: "List the files on a page, with links to download them",
  })
  @ZodResponse({ status: 200, type: PageAttachmentsDto })
  async list(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
  ) {
    return this.service.getForPage({ pagePublicId, userId: user.id });
  }

  @Get(":attachmentPublicId/text")
  @ApiOperation({
    operationId: "getPageAttachmentText",
    summary: "Read a text file on a page, such as an HTML widget",
  })
  @ApiParam({ name: "attachmentPublicId" })
  @ZodResponse({ status: 200, type: PageAttachmentTextDto })
  async text(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Param("attachmentPublicId") attachmentPublicId: string,
  ) {
    return this.service.getText({
      pagePublicId,
      attachmentPublicId,
      userId: user.id,
    });
  }

  @Post()
  @ApiOperation({
    operationId: "uploadPageAttachment",
    summary: "Upload a file to a page",
  })
  @ApiRawUpload()
  @ZodResponse({ status: 201, type: PageAttachmentDto })
  async upload(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Req() req: Request,
  ) {
    return this.service.upload({
      ...readUploadHeaders(req, MAX_ATTACHMENT_BYTES),
      body: req,
      pagePublicId,
      userId: user.id,
    });
  }
}

@AuthenticatedController("Pages", "page-attachments")
export class PageAttachmentDeleteController {
  constructor(private readonly service: PageAttachmentService) {}

  @Delete(":attachmentPublicId")
  @ApiOperation({
    operationId: "deletePageAttachment",
    summary: "Delete a file from a page, for good",
  })
  @ApiParam({ name: "attachmentPublicId" })
  @NoContent()
  async delete(
    @CurrentUser() user: User,
    @Param("attachmentPublicId") attachmentPublicId: string,
  ): Promise<void> {
    await this.service.delete({ attachmentPublicId, userId: user.id });
  }
}

@AuthenticatedController("Questions", "questions/:questionPublicId/attachments")
@ApiParam({ name: "questionPublicId" })
export class AnswerAttachmentController {
  constructor(private readonly service: PageAttachmentService) {}

  @Post()
  @UseGuards(InPersonGuard)
  @ApiOperation({
    operationId: "uploadAnswerAttachment",
    summary:
      "Upload a file for your answer to a question. It goes on the question's page. Only in person",
  })
  @ApiRawUpload()
  @ZodResponse({ status: 201, type: PageAttachmentDto })
  async upload(
    @CurrentUser() user: User,
    @Param("questionPublicId") questionPublicId: string,
    @Req() req: Request,
  ) {
    return this.service.uploadForAnswer({
      ...readUploadHeaders(req, MAX_ATTACHMENT_BYTES),
      body: req,
      questionPublicId,
      userId: user.id,
    });
  }
}
