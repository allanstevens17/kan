import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { listColours } from "@kan/shared/constants";

// Fork additions: a list's colour, and what its cards show.
export const listColourSchema = z
  .enum(listColours)
  .nullable()
  .describe(`List colour: one of ${listColours.join(", ")}, or null for none.`);

export const listShowCardIdSchema = z
  .boolean()
  .describe("Whether cards in this list show their ID, such as FQ-60.");

export const listShowDoneSchema = z
  .boolean()
  .describe(
    "Whether cards in this list show the circle that marks them done. False means the list holds information, not tasks.",
  );

export const ListResponseSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  colour: listColourSchema,
  showCardId: listShowCardIdSchema,
  showDone: listShowDoneSchema,
});

export const ListDetailResponseSchema = ListResponseSchema.extend({
  boardPublicId: z.string(),
});

export class ListDetailResponseDto extends createZodDto(
  ListDetailResponseSchema,
) {}

export const CreateListSchema = z.object({
  name: z.string().min(1).describe("List name."),
  boardPublicId: z
    .string()
    .min(12)
    .describe("Public ID of the board to add the list to."),
});

export class CreateListDto extends createZodDto(CreateListSchema) {}

export const UpdateListSchema = z.object({
  name: z.string().min(1).optional().describe("New list name."),
  colour: listColourSchema.optional(),
  showCardId: listShowCardIdSchema.optional(),
  showDone: listShowDoneSchema.optional(),
  index: z
    .number()
    .optional()
    .describe("Zero-based position of the list on the board; 0 is leftmost."),
  afterListPublicId: z
    .string()
    .min(12)
    .optional()
    .describe("Put the list straight after this list. Use instead of index."),
  beforeListPublicId: z
    .string()
    .min(12)
    .optional()
    .describe("Put the list straight before this list. Use instead of index."),
});

export class UpdateListDto extends createZodDto(UpdateListSchema) {}

export const DeleteListResponseSchema = z.object({
  success: z.boolean(),
});

export class DeleteListResponseDto extends createZodDto(
  DeleteListResponseSchema,
) {}
