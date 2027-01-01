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
  CardGitHubFilesDto,
  GitHubFileDto,
} from "../../github/dto/github.dto.js";
import { GitHubService } from "../../github/github.service.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { cardPublicId } from "./public-ids.js";

const FileIdSchema = z.object({
  filePublicId: z
    .string()
    .describe(
      "12-character public ID of the file: that of a board's tab of type 'file' (from get_board), or from list_card_github_files.",
    ),
});
const CardIdSchema = z.object({ cardPublicId });

type McpRequest = { user?: unknown } | undefined;

// Fork addition
@UseFilters(McpExceptionFilter)
@McpController()
export class GitHubTools {
  constructor(private readonly gitHubService: GitHubService) {}

  @Tool({
    name: "get_github_file",
    description:
      "Read a file on GitHub that is shown on a board or card, as it is now. It can't be changed from here.",
    parameters: FileIdSchema,
  })
  @McpResponse(GitHubFileDto)
  async getFile(
    @Payload() args: z.infer<typeof FileIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.gitHubService.getFile({ ...args, userId: user.id });
  }

  @Tool({
    name: "list_card_github_files",
    description:
      "List the files on GitHub that are shown on a card. Read one with get_github_file.",
    parameters: CardIdSchema,
  })
  @McpResponse(CardGitHubFilesDto)
  async listCardFiles(
    @Payload() args: z.infer<typeof CardIdSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: McpRequest,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.gitHubService.getCardFiles({ ...args, userId: user.id });
  }
}
