import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { agentTools, boardTabKinds } from "@kan/db/schema";

import { CommentSchema } from "../../card/dto/card.dto.js";
import { agentNoteSchema } from "../../page-agent-note/dto/page-agent-note.dto.js";
import { upkeepSchema } from "../../page-upkeep/dto/page-upkeep.dto.js";

export const MAX_PAGE_LENGTH = 100_000;
const MAX_NAME_LENGTH = 100;

const tabIdSchema = z
  .string()
  .describe(
    "A page's public ID, or 'board' or 'calendar' for those two tabs, which every board has one of. A For you area has 'tasks' instead.",
  );

export const boardTabSchema = z.object({
  publicId: tabIdSchema,
  type: z
    .enum(boardTabKinds)
    .describe(
      "'file' is a page that shows a file on GitHub. Read it with getGitHubFile. 'tasks' is My tasks in a For you area. Read it with getForYouTasks.",
    ),
  name: z
    .string()
    .nullable()
    .describe(
      "Null for Board and Calendar, unless they were renamed, and for My tasks.",
    ),
  shortName: z
    .string()
    .nullable()
    .describe(
      "What a page's tab on a board says instead of the page's name. Null when it says that name.",
    ),
  isPublic: z
    .boolean()
    .describe("Whether visitors of a public board can read the page."),
  isDefault: z
    .boolean()
    .describe(
      "Whether the board opens on this tab. When no tab says so, it opens on Board, or My tasks in a For you area.",
    ),
  isNarrow: z.boolean().describe("Whether the page keeps to a readable width."),
  parentPublicId: z
    .string()
    .nullable()
    .describe(
      "The page it is under, in a workspace's Pages area. Null at the top of it, and on a board.",
    ),
});

export class BoardTabsDto extends createZodDto(
  z.object({
    results: z
      .array(boardTabSchema)
      .describe(
        "The board's tabs, in order. In a Pages area, what is under a page comes right after it.",
      ),
  }),
) {}

export class RemovedBoardTabsDto extends createZodDto(
  z.object({
    results: z
      .array(
        boardTabSchema.pick({ publicId: true, type: true, name: true }).extend({
          excerpt: z
            .string()
            .describe("How the page's text starts, or where its file is."),
          subpageCount: z
            .number()
            .describe(
              "How many pages under it were removed along with it. They come back with it, or are deleted with it.",
            ),
          removedAt: z.iso.datetime(),
          removedBy: z.string().nullable(),
        }),
      )
      .describe("Pages that were removed, newest first."),
  }),
) {}

const nameSchema = z.string().trim().min(1).max(MAX_NAME_LENGTH);
const shortNameSchema = nameSchema.nullable().optional();
const contentSchema = z.string().max(MAX_PAGE_LENGTH);
export const parentPageSchema = z
  .string()
  .nullable()
  .describe(
    "Public ID of the page to put it under, or null for the top. Only in a workspace's Pages area, where it goes at the end of what is there.",
  );

export const CreatePageSchema = z.object({
  name: nameSchema.describe(
    "The page's name. It is the title over its text, and what its tab says.",
  ),
  shortName: shortNameSchema.describe(
    "For a page on a board whose name is long: one to three words for its tab. The title over the text stays the name.",
  ),
  content: contentSchema
    .optional()
    .describe("The page's text as markdown. Tables and links work."),
  copyOf: z
    .string()
    .optional()
    .describe(
      "Public ID of a page on the same board to copy. Its text is used instead of content, and the new page goes right after it.",
    ),
  parentPage: parentPageSchema.optional(),
});

export class CreatePageDto extends createZodDto(CreatePageSchema) {}

export const UpdateBoardTabSchema = z.object({
  name: nameSchema
    .optional()
    .describe(
      "New name for the tab. For a page, also the title over its text.",
    ),
  shortName: shortNameSchema.describe(
    "Only for a page: what its tab says instead of its name, one to three words. Null to say the name again.",
  ),
  isPublic: z
    .boolean()
    .optional()
    .describe("Show a page to visitors of a public board, or stop doing so."),
  isDefault: z
    .literal(true)
    .optional()
    .describe("Open the board on this tab from now on."),
  isNarrow: z
    .boolean()
    .optional()
    .describe("Keep a page to a readable width, or let it fill the screen."),
  index: z
    .number()
    .optional()
    .describe(
      "Zero-based place in the row of tabs, or among the pages under the same one.",
    ),
  parentPage: parentPageSchema.optional(),
  afterTab: tabIdSchema
    .optional()
    .describe(
      "Put the tab straight after this one: a page's public ID, 'board' or 'calendar'. Use instead of index.",
    ),
  beforeTab: tabIdSchema
    .optional()
    .describe(
      "Put the tab straight before this one: a page's public ID, 'board' or 'calendar'. Use instead of index.",
    ),
});

export class UpdateBoardTabDto extends createZodDto(UpdateBoardTabSchema) {}

const pageVersionSchema = z.object({
  publicId: z.string(),
  savedAt: z.iso.datetime(),
  savedBy: z
    .object({
      name: z.string().nullable(),
      agent: z
        .object({ name: z.string().nullable(), tool: z.enum(agentTools) })
        .nullable()
        .describe("Set when an agent saved it for that person."),
    })
    .nullable(),
});

export class PageVersionsDto extends createZodDto(
  z.object({
    results: z
      .array(pageVersionSchema)
      .describe("Saved versions, newest first. The first one is the page."),
  }),
) {}

export class PageVersionDto extends createZodDto(
  pageVersionSchema.extend({ content: z.string() }),
) {}

export class PageDto extends createZodDto(
  z.object({
    publicId: z.string(),
    name: z.string(),
    isPublic: z.boolean(),
    isNarrow: z.boolean(),
    commentCount: z.number(),
    attachmentCount: z
      .number()
      .describe("Files on it. List them to read or download one."),
    content: z.string().describe("The page's text as markdown."),
    agentNotes: z
      .array(agentNoteSchema)
      .describe(
        "What agents noted on the page for other agents, newest first. Not part of its text, so leave it out when saving.",
      ),
    upkeep: upkeepSchema
      .nullable()
      .describe("How often an agent brings the page up to date, if one does."),
    version: pageVersionSchema
      .nullable()
      .describe(
        "The newest version. Pass its public ID as basedOn when saving. Null for a page nobody wrote on yet.",
      ),
    board: z.object({
      publicId: z.string(),
      name: z.string(),
      isPagesArea: z
        .boolean()
        .describe("Whether it is the workspace's Pages area, not a board."),
    }),
  }),
) {}

export class PageCommentDto extends createZodDto(CommentSchema) {}

const pageCommentSchema = z.object({
  publicId: z.string(),
  comment: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime().nullable(),
  createdBy: z
    .object({
      id: z.string(),
      name: z.string().nullable(),
      image: z.string().nullable(),
    })
    .nullable()
    .describe("Null if the user was deleted."),
  agent: z
    .object({
      name: z.string().nullable(),
      tool: z.enum(agentTools),
      image: z.string().nullable(),
    })
    .nullable()
    .describe("Set when an agent wrote it for that person."),
});

export class PageCommentDetailDto extends createZodDto(pageCommentSchema) {}

export class PageCommentsDto extends createZodDto(
  z.object({
    results: z.array(pageCommentSchema).describe("Oldest first."),
  }),
) {}

export const SavePageSchema = z.object({
  content: contentSchema.describe(
    "The whole page as markdown. Replaces what is there.",
  ),
  basedOn: z
    .string()
    .nullable()
    .describe(
      "Public ID of the version this was written from, as read with the page, or null if it had none. Refused with 409 if the page was changed since.",
    ),
  keepPrevious: z
    .boolean()
    .optional()
    .describe(
      "Keep the version before this one in the history, even if it was just saved.",
    ),
});

export class SavePageDto extends createZodDto(SavePageSchema) {}

export const ChangeWidgetSchema = z.object({
  change: z
    .record(z.string(), z.unknown())
    .describe(
      "The parts of the widget to change, such as items or series. Each replaces what was there, null takes it out, and the rest stays.",
    ),
});

export class ChangeWidgetDto extends createZodDto(ChangeWidgetSchema) {}

export class WidgetChangedDto extends createZodDto(
  z.object({ pagePublicId: z.string(), name: z.string() }),
) {}
