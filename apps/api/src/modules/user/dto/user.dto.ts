import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { agentTools } from "@kan/db/schema";

export const UserResponseSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string().nullable(),
  image: z.string().nullable(),
  hasPassword: z.boolean(),
  hasMagicLinkAccount: z.boolean(),
  apiKey: z.object({ prefix: z.string().nullable() }).nullable(),
  agent: z
    .object({ name: z.string().nullable(), tool: z.enum(agentTools) })
    .nullable()
    .describe(
      "Set when an agent asks with its own key. It works for this user, and what it does is marked as the agent's.",
    ),
});

export class UserResponseDto extends createZodDto(UserResponseSchema) {}

export const UpdateUserSchema = z.object({
  name: z.string().optional().describe("New display name."),
  image: z.string().optional().describe("New avatar image URL."),
});

export class UpdateUserDto extends createZodDto(UpdateUserSchema) {}

export const SetPasswordSchema = z.object({
  newPassword: z.string().min(8, "Password must be at least 8 characters"),
});

export class SetPasswordDto extends createZodDto(SetPasswordSchema) {}

export const SuccessResponseSchema = z.object({ success: z.boolean() });

export class SuccessResponseDto extends createZodDto(SuccessResponseSchema) {}
