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
  AgentNoteDto,
  DeleteAgentNoteResponseDto,
  SaveAgentNoteSchema,
} from "../../page-agent-note/dto/page-agent-note.dto.js";
import { PageAgentNoteService } from "../../page-agent-note/page-agent-note.service.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { agentNotePublicId, pagePublicId } from "./public-ids.js";

const SaveNoteSchema = SaveAgentNoteSchema.extend({ pagePublicId });
const DeleteNoteSchema = z.object({
  pagePublicId,
  notePublicId: agentNotePublicId,
});

/** Fork addition. */
@UseFilters(McpExceptionFilter)
@McpController()
export class PageAgentNoteTools {
  constructor(private readonly service: PageAgentNoteService) {}

  @Tool({
    name: "save_agent_note",
    description:
      "Save your own note for other agents on a page: where things came from, how they were worked out, what to check next. You have one on each page, and saving replaces it, so read the page with get_page first. What people need goes in the page's text.",
    parameters: SaveNoteSchema,
  })
  @McpResponse(AgentNoteDto)
  async saveAgentNote(
    @Payload() args: z.infer<typeof SaveNoteSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.service.saveNote({ ...args, userId: user.id });
  }

  @Tool({
    name: "delete_agent_note",
    description:
      "Delete your own note for other agents from a page, once it no longer helps.",
    parameters: DeleteNoteSchema,
  })
  @McpResponse(DeleteAgentNoteResponseDto)
  async deleteAgentNote(
    @Payload() args: z.infer<typeof DeleteNoteSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.service.delete({ ...args, userId: user.id });
  }
}
