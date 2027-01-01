import { Module } from "@nestjs/common";

import { BoardTabController, PageController } from "./board-tab.controller.js";
import { BoardTabService } from "./board-tab.service.js";

@Module({
  controllers: [BoardTabController, PageController],
  providers: [BoardTabService],
  exports: [BoardTabService],
})
export class BoardTabModule {}
