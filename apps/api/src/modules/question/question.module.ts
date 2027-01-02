import { Module } from "@nestjs/common";

import { BoardTabModule } from "../board-tab/board-tab.module.js";
import {
  DecisionController,
  PageQuestionController,
  QuestionController,
} from "./question.controller.js";
import { QuestionService } from "./question.service.js";

@Module({
  imports: [BoardTabModule],
  controllers: [PageQuestionController, DecisionController, QuestionController],
  providers: [QuestionService],
  exports: [QuestionService],
})
export class QuestionModule {}
