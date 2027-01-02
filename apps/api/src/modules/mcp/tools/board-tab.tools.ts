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
import {
  BoardTabsDto,
  CreatePageSchema,
  PageCommentDetailDto,
  PageCommentsDto,
  PageDto,
  SavePageSchema,
  UpdateBoardTabSchema,
} from "../../board-tab/dto/board-tab.dto.js";
import { CommentSchema } from "../../card/dto/card.dto.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { boardPublicId, pagePublicId } from "./public-ids.js";

const tab = z
  .string()
  .describe(
    "Which tab: a page's 12-character public ID, 'board' or 'calendar'. Get them from get_board.",
  );

const PageIdSchema = z.object({ pagePublicId });
const CreatePageOnBoardSchema = CreatePageSchema.extend({ boardPublicId });
const AddPageCommentSchema = CommentSchema.extend({ pagePublicId });
const SavePageWithIdSchema = SavePageSchema.extend({ pagePublicId });
const UpdateTabSchema = UpdateBoardTabSchema.extend({ boardPublicId, tab });
const RemovePageSchema = z.object({
  boardPublicId,
  tab: z.string().describe("The page's 12-character public ID."),
});

type McpRequest = { user?: unknown } | undefined;

// Fork addition
@UseFilters(McpExceptionFilter)
@McpController()
export class BoardTabTools {
  constructor(private readonly boardTabService: BoardTabService) {}

  @Tool({
    name: "get_page",
    description:
      "Read a page: its markdown, the version to pass as basedOn when saving, and what other agents noted about it, in agentNotes. For a tab of type 'file', use get_github_file.",
    parameters: PageIdSchema,
  })
  @McpResponse(PageDto)
  async getPage(
    @Payload() args: z.infer<typeof PageIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardTabService.getPage({ ...args, userId: user.id });
  }

  @Tool({
    name: "create_page",
    description:
      "Add a page to a board's tabs, or to a workspace's Pages area with the boardPublicId from get_pages_area, on behalf of the current user. Pages hold information, such as notes and tables of links. Work that needs doing goes on cards.",
    parameters: CreatePageOnBoardSchema,
  })
  @McpResponse(PageDto)
  async createPage(
    @Payload() args: z.infer<typeof CreatePageOnBoardSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardTabService.createPage({ ...args, userId: user.id });
  }

  @Tool({
    name: "save_page",
    description:
      "Replace a page's text with new markdown, on behalf of the current user. Read it with get_page first and keep what you weren't asked to change.",
    parameters: SavePageWithIdSchema,
  })
  @McpResponse(PageDto)
  async savePage(
    @Payload() args: z.infer<typeof SavePageWithIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardTabService.savePage({ ...args, userId: user.id });
  }

  @Tool({
    name: "update_board_tab",
    description:
      "Rename a board's tab, move it, put a page in the Pages area under another one, make it the one the board opens on, set a page's width or show a page to visitors of a public board, on behalf of the current user.",
    parameters: UpdateTabSchema,
  })
  @McpResponse(BoardTabsDto)
  async updateTab(
    @Payload() args: z.infer<typeof UpdateTabSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardTabService.updateTab({ ...args, userId: user.id });
  }

  @Tool({
    name: "remove_board_tab",
    description:
      "Remove a page from a board or the Pages area, with the pages under it, on behalf of the current user. It can be brought back in Kan.",
    parameters: RemovePageSchema,
  })
  @McpResponse(BoardTabsDto)
  async removeTab(
    @Payload() args: z.infer<typeof RemovePageSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardTabService.removeTab({ ...args, userId: user.id });
  }

  @Tool({
    name: "get_page_comments",
    description: "List the comments on a page, oldest first.",
    parameters: PageIdSchema,
  })
  @McpResponse(PageCommentsDto)
  async getPageComments(
    @Payload() args: z.infer<typeof PageIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardTabService.getComments({ ...args, userId: user.id });
  }

  @Tool({
    name: "add_page_comment",
    description: "Add a comment to a page, on behalf of the current user.",
    parameters: AddPageCommentSchema,
  })
  @McpResponse(PageCommentDetailDto)
  async addPageComment(
    @Payload() args: z.infer<typeof AddPageCommentSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.boardTabService.addComment({ ...args, userId: user.id });
  }
}
