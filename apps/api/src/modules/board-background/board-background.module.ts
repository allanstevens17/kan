import { Module } from "@nestjs/common";

import {
  BackgroundPhotoController,
  BoardBackgroundController,
} from "./board-background.controller.js";
import { BoardBackgroundService } from "./board-background.service.js";

@Module({
  controllers: [BoardBackgroundController, BackgroundPhotoController],
  providers: [BoardBackgroundService],
})
export class BoardBackgroundModule {}
