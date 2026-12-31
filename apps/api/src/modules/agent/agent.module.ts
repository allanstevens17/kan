import { Module } from "@nestjs/common";

import {
  AgentConnectionController,
  AgentController,
  AgentSetupController,
  BoardAgentController,
} from "./agent.controller.js";
import { AgentService } from "./agent.service.js";

@Module({
  controllers: [
    AgentController,
    AgentConnectionController,
    AgentSetupController,
    BoardAgentController,
  ],
  providers: [AgentService],
  exports: [AgentService],
})
export class AgentModule {}
