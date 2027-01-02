import { Module } from "@nestjs/common";

import { BoardTabModule } from "../board-tab/board-tab.module.js";
import {
  MyUpkeepController,
  PageUpkeepController,
} from "./page-upkeep.controller.js";
import { PageUpkeepService } from "./page-upkeep.service.js";

@Module({
  imports: [BoardTabModule],
  controllers: [PageUpkeepController, MyUpkeepController],
  providers: [PageUpkeepService],
  exports: [PageUpkeepService],
})
export class PageUpkeepModule {}
