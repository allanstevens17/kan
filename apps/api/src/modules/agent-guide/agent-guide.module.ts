import { Module } from "@nestjs/common";

import {
  AgentGuideController,
  WorkspaceAgentGuideController,
} from "./agent-guide.controller.js";
import { AgentGuideService } from "./agent-guide.service.js";

@Module({
  controllers: [WorkspaceAgentGuideController, AgentGuideController],
  providers: [AgentGuideService],
  exports: [AgentGuideService],
})
export class AgentGuideModule {}
