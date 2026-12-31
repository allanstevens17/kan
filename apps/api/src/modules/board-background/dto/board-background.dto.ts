// Fork addition: what a board is drawn on.
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { boardGradients, boardSolidColours } from "@kan/shared/constants";

const gradientSchema = z.object({
  type: z.literal("gradient"),
  key: z.enum(boardGradients),
});

const colourSchema = z.object({
  type: z.literal("colour"),
  key: z.enum(boardSolidColours),
});

const photoSchema = z.object({
  photoId: z.string().describe("The photo's ID on Unsplash."),
  url: z.string().describe("Image URL; add w and q parameters to resize it."),
  authorName: z.string(),
  authorUsername: z.string(),
});

const uploadedImageSchema = z.object({
  imagePublicId: z.string(),
  url: z
    .string()
    .nullable()
    .describe("Signed image URL. Null when file storage isn't set up."),
});

export const boardBackgroundSchema = z
  .discriminatedUnion("type", [
    gradientSchema,
    colourSchema,
    photoSchema.extend({ type: z.literal("photo") }),
    uploadedImageSchema.extend({ type: z.literal("upload") }),
  ])
  .nullable()
  .describe("What the board is drawn on. Null is the plain page.");

export const boardBackgroundInputSchema = z
  .discriminatedUnion("type", [
    gradientSchema,
    colourSchema,
    z.object({
      type: z.literal("photo"),
      photoId: z
        .string()
        .regex(/^[A-Za-z0-9_-]{1,32}$/)
        .describe("An Unsplash photo ID."),
    }),
    z.object({
      type: z.literal("upload"),
      imagePublicId: z
        .string()
        .length(12)
        .describe("One of the workspace's uploaded background images."),
    }),
  ])
  .nullable()
  .describe("What to draw the board on. Null goes back to the plain page.");

export type BoardBackgroundInput = z.infer<typeof boardBackgroundInputSchema>;

export class BackgroundImageDto extends createZodDto(uploadedImageSchema) {}

export class BackgroundImagesDto extends createZodDto(
  z.object({
    results: z
      .array(uploadedImageSchema)
      .describe("Images uploaded to the board's workspace, newest first."),
  }),
) {}

export class BackgroundPhotosQueryDto extends createZodDto(
  z.object({
    query: z
      .string()
      .trim()
      .max(100)
      .optional()
      .describe("What to search Unsplash for. Leave out for the starter set."),
    page: z.coerce.number().int().min(1).max(50).default(1),
  }),
) {}

export class BackgroundPhotosDto extends createZodDto(
  z.object({
    results: z.array(photoSchema),
    hasMore: z.boolean(),
    searchEnabled: z
      .boolean()
      .describe("Whether this server has an Unsplash key to search with."),
  }),
) {}
