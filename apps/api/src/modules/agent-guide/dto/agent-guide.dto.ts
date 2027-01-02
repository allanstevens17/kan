import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { widgetTypes } from "@kan/shared/widgets";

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

export const WidgetGuideQuerySchema = z.object({
  type: z
    .enum([...widgetTypes, "all"])
    .optional()
    .describe(
      "A type of widget, for its parts and an example. Leave out for what there is and how to make a good page.",
    ),
});

export class WidgetGuideQueryDto extends createZodDto(WidgetGuideQuerySchema) {}

export class WidgetGuideResponseDto extends createZodDto(
  z.object({ text: z.string().describe("Markdown for the agent to follow.") }),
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
  z.object({
    text: z.string().describe("Markdown for the agent to follow."),
    workspace: z
      .object({ publicId: z.string() })
      .nullable()
      .describe("The workspace whose guide is included."),
  }),
) {}

export class AgentWorkspacesOfQueryDto extends createZodDto(
  z.object({
    ids: z
      .string()
      .regex(/^[a-z0-9]{12}(,[a-z0-9]{12}){0,49}$/)
      .describe(
        "Up to 50 public IDs with commas between them: of workspaces, boards, lists, cards, labels, checklists, checklist items or attachments.",
      ),
  }),
) {}

export class AgentWorkspacesOfResponseDto extends createZodDto(
  z.object({
    results: z.array(
      z.object({ publicId: z.string(), name: z.string(), slug: z.string() }),
    ),
  }),
) {}
