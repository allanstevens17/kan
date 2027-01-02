import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import {
  BoardTabsDto,
  parentPageSchema,
} from "../../board-tab/dto/board-tab.dto.js";

export class PagesAreaDto extends createZodDto(
  BoardTabsDto.schema.extend({
    boardPublicId: z
      .string()
      .describe(
        "The area's public ID. Use it where a board's is asked for, to add, change, move and remove its pages.",
      ),
  }),
) {}

export class PagePlaceDto extends createZodDto(
  z.object({
    publicId: z.string(),
    boardPublicId: z.string(),
    workspacePublicId: z.string(),
    isInPages: z
      .boolean()
      .describe("Whether it is in the workspace's Pages area, not on a board."),
  }),
) {}

export const MovePageToPagesSchema = z.object({
  parentPage: parentPageSchema.default(null),
});

export class MovePageToPagesDto extends createZodDto(MovePageToPagesSchema) {}
