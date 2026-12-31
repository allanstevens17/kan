import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export const MAX_GUIDE_LENGTH = 20_000;

export class SaveAgentGuideDto extends createZodDto(
  z.object({
    content: z
      .string()
      .max(MAX_GUIDE_LENGTH)
      .describe("The whole guide as plain text or markdown. Replaces it."),
  }),
) {}

const AgentGuideVersionSchema = z.object({
  publicId: z.string(),
  content: z.string(),
  savedAt: z.string(),
  savedBy: z.string().nullable(),
});

export class AgentGuideResponseDto extends createZodDto(
  z.object({
    content: z.string(),
    canEdit: z.boolean(),
    versions: z
      .array(AgentGuideVersionSchema)
      .describe("Saved versions, newest first. The first one is in use."),
  }),
) {}

export class AgentOrientationQueryDto extends createZodDto(
  z.object({
    workspace: z
      .string()
      .optional()
      .describe("A workspace's public ID, slug or name, to include its guide."),
  }),
) {}

export class AgentOrientationResponseDto extends createZodDto(
  z.object({ text: z.string().describe("Markdown for the agent to follow.") }),
) {}
