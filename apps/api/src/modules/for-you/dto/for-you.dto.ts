import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { agentTools } from "@kan/db/schema";

const personSchema = z.object({
  name: z.string().nullable(),
  image: z.string().nullable(),
});

export const areaPersonSchema = personSchema.extend({
  memberPublicId: z
    .string()
    .nullable()
    .describe("Null once they left the workspace."),
  isYou: z.boolean(),
});

const isTimeZone = (value: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

export class ForYouTimeQueryDto extends createZodDto(
  z.object({
    timeZone: z
      .string()
      .max(64)
      .refine(isTimeZone, "Not a time zone")
      .default("UTC")
      .describe(
        "Where it is today, such as 'America/New_York'. Decides what was put away until today, and what is due.",
      ),
  }),
) {}

export class ForYouQueryDto extends createZodDto(
  z.object({
    member: z
      .string()
      .optional()
      .describe(
        "Public ID of the workspace member whose area to open. Yours without it. Only workspace admins can open someone else's.",
      ),
  }),
) {}

export class ForYouDto extends createZodDto(
  z.object({
    boardPublicId: z
      .string()
      .describe(
        "The area's public ID. Use it where a board's is asked for: to read it with getBoard, and to list, add and change its pages.",
      ),
    person: areaPersonSchema,
  }),
) {}

export class ForYouPeopleDto extends createZodDto(
  z.object({
    results: z
      .array(
        areaPersonSchema.extend({
          memberPublicId: z.string(),
          boardPublicId: z
            .string()
            .nullable()
            .describe(
              "Their area's public ID. Null if it was never opened: getForYou makes it.",
            ),
        }),
      )
      .describe(
        "Whose areas you can open: everyone's as a workspace admin, otherwise only your own.",
      ),
  }),
) {}

const taskSchema = z.object({
  type: z
    .enum(["card", "step"])
    .describe("A card with their name on it, or a checklist item on a card."),
  publicId: z.string().describe("Of the card, or of the checklist item."),
  title: z.string(),
  dueDate: z.iso
    .datetime()
    .nullable()
    .describe("A step without a date of its own is due when its card is."),
  createdAt: z.iso.datetime(),
  card: z.object({
    publicId: z.string(),
    title: z.string(),
    cardNumber: z.number().nullable(),
    listName: z.string(),
  }),
  board: z.object({ publicId: z.string(), name: z.string() }),
});

const waitingPageSchema = z.object({
  publicId: z.string(),
  name: z.string(),
  board: z.object({
    publicId: z.string(),
    name: z.string(),
    isForYou: z.boolean().describe("Whether it is a For you area."),
    isPagesArea: z
      .boolean()
      .describe("Whether it is the workspace's Pages area."),
  }),
  questionPublicIds: z
    .array(z.string())
    .describe(
      "The questions that wait for an answer, as they are on the page.",
    ),
  askedBy: z
    .array(
      personSchema.extend({
        agent: personSchema
          .extend({ tool: z.enum(agentTools) })
          .nullable()
          .describe("Set when an agent asked for that person."),
      }),
    )
    .describe("Everyone who asked one of them."),
  since: z.iso.datetime().describe("When the oldest of them was asked."),
  dueDate: z.iso
    .date()
    .nullable()
    .describe("The first day an answer is needed by, if any."),
});

export class ForYouTasksDto extends createZodDto(
  z.object({
    person: areaPersonSchema,
    cardPrefix: z.string().describe("Goes before a card's number."),
    canCheckOff: z
      .boolean()
      .describe("Whether you may mark these cards and steps done."),
    pages: z
      .array(waitingPageSchema)
      .describe("Pages with questions that wait for them, oldest first."),
    tasks: z
      .array(taskSchema)
      .describe(
        "What isn't done yet, on every board both you and they can open. By due date, the ones without last.",
      ),
  }),
) {}

export class ForYouCountsDto extends createZodDto(
  z.object({
    results: z
      .array(
        z.object({
          workspacePublicId: z.string(),
          pages: z.number().describe("Pages with questions for you."),
          late: z.number().describe("Cards and steps that are late."),
          today: z.number().describe("Cards and steps due today."),
        }),
      )
      .describe("What needs you now, for each of your workspaces."),
  }),
) {}
