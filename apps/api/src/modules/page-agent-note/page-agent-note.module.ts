import { Module } from "@nestjs/common";

import { BoardTabModule } from "../board-tab/board-tab.module.js";
import { PageAgentNoteController } from "./page-agent-note.controller.js";
import { PageAgentNoteService } from "./page-agent-note.service.js";

@Module({
  imports: [BoardTabModule],
  controllers: [PageAgentNoteController],
  providers: [PageAgentNoteService],
  exports: [PageAgentNoteService],
})
export class PageAgentNoteModule {}
