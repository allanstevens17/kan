import { UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import {
  AskQuestionSchema,
  PageQuestionsDto,
  QuestionDto,
  QuestionNoteSchema,
  QuestionsDto,
  ReviseQuestionSchema,
} from "../../question/dto/question.dto.js";
import { QuestionService } from "../../question/question.service.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import {
  pagePublicId,
  questionPublicId,
  workspacePublicId,
} from "./public-ids.js";

const PageIdSchema = z.object({ pagePublicId });
const QuestionIdSchema = z.object({ questionPublicId });
const AskOnPageSchema = AskQuestionSchema.omit({ isPlaced: true }).extend({
  pagePublicId,
});
const ReviseWithIdSchema = ReviseQuestionSchema.extend({ questionPublicId });
const NoteWithIdSchema = QuestionNoteSchema.extend({ questionPublicId });
const DecisionsSchema = z.object({
  workspacePublicId,
  q: z
    .string()
    .max(300)
    .optional()
    .describe("The question you have, or words from it. Newest without it."),
});

type McpRequest = { user?: unknown } | undefined;

// Fork addition. Answering isn't here: only people can, in person.
@UseFilters(McpExceptionFilter)
@McpController()
export class QuestionTools {
  constructor(private readonly questionService: QuestionService) {}

  @Tool({
    name: "list_page_questions",
    description:
      "List the questions asked on a page, with their answers. In the page's text each is a ```question block with its ID, to be left where it is.",
    parameters: PageIdSchema,
  })
  @McpResponse(PageQuestionsDto)
  async onPage(
    @Payload() args: z.infer<typeof PageIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.questionService.getForPage({ ...args, userId: user.id });
  }

  @Tool({
    name: "ask_question",
    description:
      "Ask people something on a page, on behalf of the current user: to choose, approve, write or do something. Look in search_decisions first, in case it was settled before.",
    parameters: AskOnPageSchema,
  })
  @McpResponse(QuestionDto)
  async ask(
    @Payload() args: z.infer<typeof AskOnPageSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.questionService.ask({ ...args, userId: user.id });
  }

  @Tool({
    name: "get_question",
    description:
      "Get a question with its answer and all that was said about it.",
    parameters: QuestionIdSchema,
  })
  @McpResponse(QuestionDto)
  async get(
    @Payload() args: z.infer<typeof QuestionIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.questionService.get({ ...args, userId: user.id });
  }

  @Tool({
    name: "revise_question",
    description:
      "Change a question you asked and ask it again, such as after it was sent back. An earlier answer or approval no longer counts.",
    parameters: ReviseWithIdSchema,
  })
  @McpResponse(QuestionDto)
  async revise(
    @Payload() args: z.infer<typeof ReviseWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.questionService.revise({ ...args, userId: user.id });
  }

  @Tool({
    name: "add_question_note",
    description:
      "Comment on a question, or for one you asked: say what you understood from the answer, what you decided if they left it to you, or withdraw it.",
    parameters: NoteWithIdSchema,
  })
  @McpResponse(QuestionDto)
  async note(
    @Payload() args: z.infer<typeof NoteWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.questionService.addNote({ ...args, userId: user.id });
  }

  @Tool({
    name: "list_asked_questions",
    description:
      "List the questions you asked that are open, were sent back, or have news you haven't taken in yet.",
    parameters: z.object({}),
  })
  @McpResponse(QuestionsDto)
  async asked(
    @Payload() _args: unknown,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.questionService.getAsked(user.id);
  }

  @Tool({
    name: "search_decisions",
    description:
      "Look up answered questions in a workspace, to see whether something was settled before.",
    parameters: DecisionsSchema,
  })
  @McpResponse(QuestionsDto)
  async decisions(
    @Payload() args: z.infer<typeof DecisionsSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.questionService.getDecisions({ ...args, userId: user.id });
  }
}
