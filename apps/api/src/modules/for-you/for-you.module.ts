import { Module } from "@nestjs/common";

import {
  ForYouController,
  WorkspaceForYouController,
} from "./for-you.controller.js";
import { ForYouService } from "./for-you.service.js";

@Module({
  controllers: [WorkspaceForYouController, ForYouController],
  providers: [ForYouService],
  exports: [ForYouService],
})
export class ForYouModule {}
