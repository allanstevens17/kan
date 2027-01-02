import { Module } from "@nestjs/common";

import { PageUpkeepModule } from "../page-upkeep/page-upkeep.module.js";
import { QuestionModule } from "../question/question.module.js";
import {
  AgentGuideController,
  WorkspaceAgentGuideController,
} from "./agent-guide.controller.js";
import { AgentGuideService } from "./agent-guide.service.js";

@Module({
  imports: [QuestionModule, PageUpkeepModule],
  controllers: [WorkspaceAgentGuideController, AgentGuideController],
  providers: [AgentGuideService],
  exports: [AgentGuideService],
})
export class AgentGuideModule {}
