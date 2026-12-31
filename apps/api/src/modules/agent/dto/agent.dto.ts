import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { agentTools } from "@kan/db/schema";

const access = ["all", "boards", "none"] as const;

const AgentSettingsSchema = z.object({
  name: z
    .string()
    .trim()
    .max(40)
    .nullable()
    .transform((name) => (name ? name : null))
    .describe("Optional. Without one, its work shows the tool's name."),
  otherWorkspaces: z
    .enum(["all", "none"])
    .describe("Access to every workspace not listed, new ones included."),
  workspaces: z
    .array(
      z.object({
        publicId: z.string(),
        access: z.enum(access),
        boardPublicIds: z
          .array(z.string())
          .max(500)
          .describe('The boards it may open, when access is "boards".'),
      }),
    )
    .max(200),
  canDelete: z.boolean(),
  canManagePeople: z.boolean(),
  canManageSettings: z.boolean(),
  othersCanAssign: z
    .boolean()
    .describe("Let other people on a board assign its cards to this agent."),
});

/** An agent as people on a board see it: never its limits or other boards. */
export const boardAgentSchema = z.object({
  publicId: z.string(),
  name: z.string().nullable(),
  tools: z
    .array(z.enum(agentTools))
    .describe("What it goes by when it has no name."),
  image: z.string().nullable(),
  ownerName: z.string().nullable().describe("Whose agent it is."),
  isOwn: z.boolean().describe("Whether it is yours."),
  status: z
    .enum(["active", "paused", "gone"])
    .describe('"gone" was removed, or can no longer open this board.'),
  canAssign: z.boolean().describe("Whether you may assign cards to it."),
  isAssigned: z.boolean().describe("Whether it has a card on this board."),
});

export class BoardAgentsResponseDto extends createZodDto(
  z.object({ results: z.array(boardAgentSchema) }),
) {}

export const AssignedCardsSchema = z.object({
  results: z.array(
    z.object({
      publicId: z.string(),
      title: z.string(),
      cardNumber: z.number().nullable(),
      dueDate: z.iso.datetime().nullable(),
      assignedBy: z.string().nullable(),
      assignedAt: z.iso
        .datetime()
        .nullable()
        .describe("Null when only steps on the card are yours."),
      steps: z
        .array(
          z.object({
            publicId: z.string(),
            title: z.string(),
            dueDate: z.iso.datetime().nullable(),
          }),
        )
        .describe("The checklist items on it that are yours and not done."),
      list: z.object({ publicId: z.string(), name: z.string() }),
      board: z.object({ publicId: z.string(), name: z.string() }),
      workspace: z.object({
        publicId: z.string(),
        name: z.string(),
        cardPrefix: z.string(),
      }),
    }),
  ),
});

export class AssignedCardsResponseDto extends createZodDto(
  AssignedCardsSchema,
) {}

export class UpdateAgentDto extends createZodDto(AgentSettingsSchema) {}

export class CreateAgentDto extends createZodDto(
  AgentSettingsSchema.extend({ tool: z.enum(agentTools) }),
) {}

export class PauseAgentDto extends createZodDto(
  z.object({ paused: z.boolean() }),
) {}

export class ConnectAgentToolDto extends createZodDto(
  z.object({ tool: z.enum(agentTools) }),
) {}

export class SuccessResponseDto extends createZodDto(
  z.object({ success: z.boolean() }),
) {}

export class AgentResponseDto extends createZodDto(
  z.object({
    publicId: z.string(),
    name: z.string().nullable(),
    otherWorkspaces: z.enum(["all", "none"]),
    workspaces: z.array(
      z.object({
        publicId: z.string(),
        access: z.enum(access),
        boardPublicIds: z.array(z.string()),
      }),
    ),
    canDelete: z.boolean(),
    canManagePeople: z.boolean(),
    canManageSettings: z.boolean(),
    othersCanAssign: z.boolean(),
    image: z.string().nullable(),
    paused: z.boolean(),
    connections: z.array(
      z.object({
        publicId: z.string(),
        tool: z.enum(agentTools),
        connected: z.boolean().describe("False until it has been set up."),
        lastActive: z.string().nullable(),
      }),
    ),
  }),
) {}

export class AgentSetupResponseDto extends createZodDto(
  z.object({
    code: z.string().describe("Works once, for one hour."),
    profile: z
      .string()
      .describe("What the kan command calls this agent on a computer."),
    tool: z.enum(agentTools),
  }),
) {}

export class FinishAgentSetupDto extends createZodDto(
  z.object({ code: z.string().max(100) }),
) {}

export class FinishAgentSetupResponseDto extends createZodDto(
  z.object({
    key: z.string(),
    profile: z.string(),
    tool: z.enum(agentTools),
  }),
) {}
