import { UseFilters } from "@nestjs/common";
import { Ctx, Payload } from "@nestjs/microservices";
import {
  McpController,
  McpExceptionFilter,
  McpRawRequest,
  Tool,
} from "@rekog/mcp-nest";
import { z } from "zod";

import { DeleteAttachmentResponseDto } from "../../attachment/dto/attachment.dto.js";
import { PageAttachmentsDto } from "../../page-attachment/dto/page-attachment.dto.js";
import { PageAttachmentService } from "../../page-attachment/page-attachment.service.js";
import { McpResponse } from "../mcp-response.js";
import { requireMcpUser } from "../mcp-user.util.js";
import { pageAttachmentPublicId, pagePublicId } from "./public-ids.js";

const ListPageAttachmentsSchema = z.object({ pagePublicId });
const DeletePageAttachmentSchema = z.object({
  attachmentPublicId: pageAttachmentPublicId,
});

/** Fork addition. */
@UseFilters(McpExceptionFilter)
@McpController()
export class PageAttachmentTools {
  constructor(private readonly service: PageAttachmentService) {}

  @Tool({
    name: "list_page_attachments",
    description:
      "List the files on a page, with a link to download each. To add one, use `kan page-upload` or POST the file to /pages/{pagePublicId}/attachments.",
    parameters: ListPageAttachmentsSchema,
  })
  @McpResponse(PageAttachmentsDto)
  async listPageAttachments(
    @Payload() args: z.infer<typeof ListPageAttachmentsSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.service.getForPage({ ...args, userId: user.id });
  }

  @Tool({
    name: "delete_page_attachment",
    description:
      "Delete a file from a page, for good, on behalf of the current user.",
    parameters: DeletePageAttachmentSchema,
  })
  @McpResponse(DeleteAttachmentResponseDto)
  async deletePageAttachment(
    @Payload() args: z.infer<typeof DeletePageAttachmentSchema>,
    @Ctx() _context: unknown,
    @McpRawRequest() rawRequest: { user?: unknown } | undefined,
  ) {
    const user = requireMcpUser(rawRequest);
    return this.service.delete({ ...args, userId: user.id });
  }
}
