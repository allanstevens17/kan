import { UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import { BoardTabService } from "../../board-tab/board-tab.service.js";
import { BoardTabsDto } from "../../board-tab/dto/board-tab.dto.js";
import {
  ForYouDto,
  ForYouPeopleDto,
  ForYouTasksDto,
  ForYouTimeQueryDto,
} from "../../for-you/dto/for-you.dto.js";
import { ForYouService } from "../../for-you/for-you.service.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { memberPublicId, workspacePublicId } from "./public-ids.js";

const GetForYouSchema = z.object({
  workspacePublicId,
  memberPublicId: memberPublicId
    .optional()
    .describe(
      "Whose area, by their 12-character public ID from list_for_you_people. Without it, your own person's.",
    ),
  timeZone: ForYouTimeQueryDto.schema.shape.timeZone,
});
const PeopleSchema = z.object({ workspacePublicId });

const GetForYouResponseSchema = ForYouDto.schema.extend({
  tabs: BoardTabsDto.schema.shape.results,
  ...ForYouTasksDto.schema.shape,
});

type McpRequest = { user?: unknown } | undefined;

// Fork addition
@UseFilters(McpExceptionFilter)
@McpController()
export class ForYouTools {
  constructor(
    private readonly forYouService: ForYouService,
    private readonly boardTabService: BoardTabService,
  ) {}

  @Tool({
    name: "get_for_you",
    description:
      "Open someone's For you area in a workspace: its pages, the cards and steps with their name on them, and the pages with questions for them. Use its boardPublicId with create_page and the other page tools. Someone else's needs a workspace admin.",
    parameters: GetForYouSchema,
  })
  @McpResponse(GetForYouResponseSchema)
  async getForYou(
    @Payload() args: z.infer<typeof GetForYouSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    const { boardPublicId } = await this.forYouService.open({
      workspacePublicId: args.workspacePublicId,
      memberPublicId: args.memberPublicId,
      userId: user.id,
    });
    const [tabs, tasks] = await Promise.all([
      this.boardTabService.getTabs({ boardPublicId, userId: user.id }),
      this.forYouService.getTasks({
        boardPublicId,
        timeZone: args.timeZone,
        userId: user.id,
      }),
    ]);
    return { boardPublicId, tabs: tabs.results, ...tasks };
  }

  @Tool({
    name: "list_for_you_people",
    description:
      "List whose For you areas the current user can open in a workspace: everyone's as an admin, otherwise only their own.",
    parameters: PeopleSchema,
  })
  @McpResponse(ForYouPeopleDto)
  async listPeople(
    @Payload() args: z.infer<typeof PeopleSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.forYouService.getPeople({ ...args, userId: user.id });
  }
}
