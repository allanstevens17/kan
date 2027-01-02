import {
  Body,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiOperation, ApiParam } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";

import type { User } from "../../common/interfaces/user.interface.js";
import { AuthenticatedController } from "../../common/decorators/authenticated-controller.decorator.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { InPersonGuard } from "../../common/guards/in-person.guard.js";
import {
  AskQuestionDto,
  DecisionsQueryDto,
  PageQuestionsDto,
  QuestionDto,
  QuestionNoteDto,
  QuestionsDto,
  RespondToQuestionDto,
  ReviseQuestionDto,
} from "./dto/question.dto.js";
import { QuestionService } from "./question.service.js";

@AuthenticatedController("Questions", "pages/:pagePublicId/questions")
@ApiParam({ name: "pagePublicId" })
export class PageQuestionController {
  constructor(private readonly questionService: QuestionService) {}

  @Get()
  @ApiOperation({
    operationId: "getPageQuestions",
    summary: "List the questions asked on a page, with their answers",
  })
  @ZodResponse({ status: 200, type: PageQuestionsDto })
  async onPage(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
  ) {
    return this.questionService.getForPage({ pagePublicId, userId: user.id });
  }

  @Post()
  @ApiOperation({
    operationId: "askQuestion",
    summary: "Ask people something on a page",
  })
  @ZodResponse({ status: 201, type: QuestionDto })
  async ask(
    @CurrentUser() user: User,
    @Param("pagePublicId") pagePublicId: string,
    @Body() input: AskQuestionDto,
  ) {
    return this.questionService.ask({
      ...input,
      pagePublicId,
      userId: user.id,
    });
  }
}

@AuthenticatedController("Questions", "workspaces/:workspacePublicId/decisions")
@ApiParam({ name: "workspacePublicId" })
export class DecisionController {
  constructor(private readonly questionService: QuestionService) {}

  @Get()
  @ApiOperation({
    operationId: "getDecisions",
    summary: "Look up answered questions in a workspace",
  })
  @ZodResponse({ status: 200, type: QuestionsDto })
  async decisions(
    @CurrentUser() user: User,
    @Param("workspacePublicId") workspacePublicId: string,
    @Query() query: DecisionsQueryDto,
  ) {
    return this.questionService.getDecisions({
      workspacePublicId,
      q: query.q,
      userId: user.id,
    });
  }
}

@AuthenticatedController("Questions", "questions")
export class QuestionController {
  constructor(private readonly questionService: QuestionService) {}

  @Get("asked")
  @ApiOperation({
    operationId: "getAskedQuestions",
    summary:
      "List the questions you asked that are open, sent back, or have news for you",
  })
  @ZodResponse({ status: 200, type: QuestionsDto })
  async asked(@CurrentUser() user: User) {
    return this.questionService.getAsked(user.id);
  }

  @Get(":questionPublicId")
  @ApiOperation({
    operationId: "getQuestion",
    summary: "Get a question with its answer and all that was said about it",
  })
  @ZodResponse({ status: 200, type: QuestionDto })
  async get(
    @CurrentUser() user: User,
    @Param("questionPublicId") questionPublicId: string,
  ) {
    return this.questionService.get({ questionPublicId, userId: user.id });
  }

  @Patch(":questionPublicId")
  @ApiOperation({
    operationId: "reviseQuestion",
    summary:
      "Change a question you asked and ask it again. An earlier answer no longer counts",
  })
  @ZodResponse({ status: 200, type: QuestionDto })
  async revise(
    @CurrentUser() user: User,
    @Param("questionPublicId") questionPublicId: string,
    @Body() input: ReviseQuestionDto,
  ) {
    return this.questionService.revise({
      ...input,
      questionPublicId,
      userId: user.id,
    });
  }

  @Post(":questionPublicId/responses")
  @UseGuards(InPersonGuard)
  @ApiOperation({
    operationId: "respondToQuestion",
    summary:
      "Answer a question for you, send it back, pass it on or put it away. Only in person",
  })
  @ZodResponse({ status: 201, type: QuestionDto })
  async respond(
    @CurrentUser() user: User,
    @Param("questionPublicId") questionPublicId: string,
    @Body() input: RespondToQuestionDto,
  ) {
    return this.questionService.respond({
      ...input,
      questionPublicId,
      userId: user.id,
    });
  }

  @Post(":questionPublicId/notes")
  @ApiOperation({
    operationId: "addQuestionNote",
    summary:
      "Comment on a question, or as its asker say what you understood, what you decided, or withdraw it",
  })
  @ZodResponse({ status: 201, type: QuestionDto })
  async note(
    @CurrentUser() user: User,
    @Param("questionPublicId") questionPublicId: string,
    @Body() input: QuestionNoteDto,
  ) {
    return this.questionService.addNote({
      ...input,
      questionPublicId,
      userId: user.id,
    });
  }
}
