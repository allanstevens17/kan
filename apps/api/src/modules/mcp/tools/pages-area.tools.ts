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
  MovePageToPagesSchema,
  PagePlaceDto,
  PagesAreaDto,
} from "../../pages-area/dto/pages-area.dto.js";
import { PagesAreaService } from "../../pages-area/pages-area.service.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { pagePublicId, workspacePublicId } from "./public-ids.js";

const GetPagesAreaSchema = z.object({ workspacePublicId });
const MovePageSchema = MovePageToPagesSchema.extend({ pagePublicId });

type McpRequest = { user?: unknown } | undefined;

// Fork addition
@UseFilters(McpExceptionFilter)
@McpController()
export class PagesAreaTools {
  constructor(private readonly pagesAreaService: PagesAreaService) {}

  @Tool({
    name: "get_pages_area",
    description:
      "List the tree of pages in a workspace's Pages area, where people look things up. Read one with get_page, or get_github_file for type 'file'. Use its boardPublicId with create_page, update_board_tab and remove_board_tab, and parentPage to say which page one goes under.",
    parameters: GetPagesAreaSchema,
  })
  @McpResponse(PagesAreaDto)
  async getPagesArea(
    @Payload() args: z.infer<typeof GetPagesAreaSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.pagesAreaService.open({ ...args, userId: user.id });
  }

  @Tool({
    name: "move_page_to_pages",
    description:
      "Move a page from its board to the workspace's Pages area, on behalf of the current user. It keeps its ID, history, comments and questions, and everyone in the workspace can read it there. It can't be moved back.",
    parameters: MovePageSchema,
  })
  @McpResponse(PagePlaceDto)
  async movePage(
    @Payload() args: z.infer<typeof MovePageSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.pagesAreaService.movePage({ ...args, userId: user.id });
  }
}
