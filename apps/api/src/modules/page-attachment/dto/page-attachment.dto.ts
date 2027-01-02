import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { agentTools } from "@kan/db/schema";

const pageAttachmentSchema = z.object({
  publicId: z.string(),
  originalFilename: z.string(),
  contentType: z.string(),
  size: z.number().describe("In bytes."),
  url: z
    .string()
    .nullable()
    .describe("Shows it. Works for hours, not for good."),
  downloadUrl: z
    .string()
    .nullable()
    .describe("Downloads it. Works for a day, not for good."),
  createdAt: z.iso.datetime(),
  addedBy: z
    .object({
      name: z.string().nullable(),
      agent: z
        .object({ name: z.string().nullable(), tool: z.enum(agentTools) })
        .nullable()
        .describe("Set when an agent added it for that person."),
    })
    .nullable(),
  canDelete: z.boolean().describe("Whether you may delete it."),
});

export class PageAttachmentDto extends createZodDto(pageAttachmentSchema) {}

export class PageAttachmentTextDto extends createZodDto(
  z.object({ text: z.string() }),
) {}

export class PageAttachmentsDto extends createZodDto(
  z.object({
    results: z.array(pageAttachmentSchema).describe("Oldest first."),
  }),
) {}
