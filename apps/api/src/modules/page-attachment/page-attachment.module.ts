import { Module } from "@nestjs/common";

import { BoardTabModule } from "../board-tab/board-tab.module.js";
import {
  AnswerAttachmentController,
  PageAttachmentController,
  PageAttachmentDeleteController,
} from "./page-attachment.controller.js";
import { PageAttachmentService } from "./page-attachment.service.js";

@Module({
  imports: [BoardTabModule],
  controllers: [
    PageAttachmentController,
    PageAttachmentDeleteController,
    AnswerAttachmentController,
  ],
  providers: [PageAttachmentService],
  exports: [PageAttachmentService],
})
export class PageAttachmentModule {}
