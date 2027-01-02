import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { agentTools } from "@kan/db/schema";
import {
  approvalOutcomes,
  questionEventTypes,
  questionInputs,
  questionKinds,
  questionStatuses,
  sendBackReasons,
} from "@kan/shared/questions";

const MAX_TITLE_LENGTH = 300;
const MAX_TEXT_LENGTH = 2_000;
const MAX_CONTENT_LENGTH = 20_000;
const MAX_ANSWER_LENGTH = 10_000;
const MAX_OPTIONS = 10;
const MAX_PEOPLE = 10;
const MAX_FILES = 10;

const day = z.iso.date();
const text = z.string().trim().max(MAX_TEXT_LENGTH);

/** A file on the page, which is named by its ID. */
export const FILE_ID = /^[a-z0-9]{12}$/;

const optionSchema = z.object({
  label: z.string().trim().min(1).max(200),
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .describe("What choosing it means, in a few words."),
  image: z
    .string()
    .max(2_000)
    .refine(
      (image) => FILE_ID.test(image) || /^https?:\/\/[^\s]+$/.test(image),
      "Give the ID of a picture on the page, or a whole https:// address",
    )
    .optional()
    .describe(
      "A picture of it: the 12-character ID of a file on the page, or an address. With one on each option, people see them side by side.",
    ),
  isSuggested: z
    .boolean()
    .optional()
    .describe("The one you would choose. Say why in reason."),
});

const fields = {
  kind: z
    .enum(questionKinds)
    .describe(
      "'choose' one or more options, 'approve' one exact thing, 'write' an answer, or 'do' something only they can.",
    ),
  title: z
    .string()
    .trim()
    .min(1)
    .max(MAX_TITLE_LENGTH)
    .describe("The question itself, in one plain sentence."),
  reason: text
    .optional()
    .describe(
      "Why you ask, and why you suggest what you suggest. Agents must give it.",
    ),
  next: text
    .optional()
    .describe(
      "What happens once it is answered, such as 'It goes out today'. Agents must give it.",
    ),
  waiting: text.optional().describe("What can't go on until it is answered."),
  content: z
    .string()
    .trim()
    .max(MAX_CONTENT_LENGTH)
    .optional()
    .describe(
      "For 'approve': the exact text, or exactly what will be done. Only this is approved, word for word.",
    ),
  options: z
    .array(optionSchema)
    .max(MAX_OPTIONS)
    .optional()
    .describe(
      "For 'choose': at least two. People can always write something else, so don't add that.",
    ),
  isMultiple: z
    .boolean()
    .optional()
    .describe("For 'choose': whether more than one can be chosen."),
  input: z
    .enum(questionInputs)
    .optional()
    .describe("For 'write': what the answer is. Text, unless you say so."),
  dueDate: day.nullable().optional().describe("By when, as YYYY-MM-DD."),
  people: z
    .array(z.string())
    .min(1)
    .max(MAX_PEOPLE)
    .optional()
    .describe(
      "Public IDs of the workspace members who may answer. The first answer settles it. An agent that leaves it out asks the person it works for.",
    ),
};

export const AskQuestionSchema = z.object({
  ...fields,
  after: z
    .string()
    .trim()
    .max(300)
    .optional()
    .describe(
      "Words from the page, such as a heading. The question goes right after them. At the end of the page without it.",
    ),
  isPlaced: z
    .boolean()
    .optional()
    .describe(
      "Leave the page's text as it is, because you add the question's block yourself.",
    ),
});

export class AskQuestionDto extends createZodDto(AskQuestionSchema) {}

export const ReviseQuestionSchema = z.object(fields).partial();

export class ReviseQuestionDto extends createZodDto(ReviseQuestionSchema) {}

const comment = z.string().trim().max(MAX_ANSWER_LENGTH).optional();

const responseSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("answer"),
    choices: z
      .array(z.number().int().min(0))
      .max(MAX_OPTIONS)
      .optional()
      .describe("Zero-based places of the options that were chosen."),
    value: z
      .string()
      .trim()
      .max(100)
      .optional()
      .describe("The number, or the date as YYYY-MM-DD."),
    outcome: z.enum(approvalOutcomes).optional().describe("For an approval."),
    text: comment.describe("What they wrote: an answer of its own or a note."),
    attachments: z
      .array(z.string())
      .max(MAX_FILES)
      .optional()
      .describe("Public IDs of files they uploaded for this answer."),
  }),
  z.object({
    type: z.literal("send_back"),
    reason: z.enum(sendBackReasons),
    text: comment,
  }),
  z.object({
    type: z.literal("pass_on"),
    people: z
      .array(z.string())
      .min(1)
      .max(MAX_PEOPLE)
      .describe("Public IDs of the workspace members who get it instead."),
    text: comment,
  }),
  z.object({
    type: z.literal("later"),
    until: day.nullable().describe("Null to take it out again."),
  }),
]);

export class RespondToQuestionDto extends createZodDto(
  z.object({
    revision: z
      .number()
      .int()
      .describe("The one they saw. Refused if the question changed since."),
    response: responseSchema,
  }),
) {}

export const QuestionNoteSchema = z.object({
  type: z
    .enum(["comment", "understood", "decided", "withdrawn"])
    .describe(
      "'comment' for a remark. The others are for whoever asked. 'understood': what you take the answer to mean, which also marks it as read. 'decided': what you chose after they told you to decide. 'withdrawn': it no longer needs an answer.",
    ),
  text: z.string().trim().max(MAX_ANSWER_LENGTH).optional(),
});

export class QuestionNoteDto extends createZodDto(QuestionNoteSchema) {}

const actorSchema = z.object({
  name: z.string().nullable(),
  image: z.string().nullable(),
  agent: z
    .object({
      name: z.string().nullable(),
      tool: z.enum(agentTools),
      image: z.string().nullable(),
    })
    .nullable()
    .describe("Set when an agent did it for that person."),
});

const attachmentsSchema = z
  .array(z.object({ publicId: z.string(), name: z.string() }))
  .describe(
    "Files that came with it. They are among the page's attachments, unless they were deleted since.",
  );

const answerSchema = z.object({
  choices: z.array(z.string()).describe("As the options were worded."),
  value: z.string().nullable().describe("A number or a date."),
  outcome: z.enum([...approvalOutcomes, "done"]).nullable(),
  attachments: attachmentsSchema,
  text: z.string().describe("What they wrote, or what the agent decided."),
  by: actorSchema.nullable(),
  at: z.iso.datetime(),
});

const questionSchema = z.object({
  publicId: z.string(),
  page: z.object({
    publicId: z.string(),
    name: z.string(),
    board: z.object({
      publicId: z.string(),
      name: z.string(),
      isPagesArea: z
        .boolean()
        .describe("Whether it is the workspace's Pages area, not a board."),
    }),
  }),
  kind: z.enum(questionKinds),
  title: z.string(),
  reason: z.string(),
  next: z.string(),
  waiting: z.string(),
  content: z.string(),
  options: z.array(
    optionSchema.extend({
      imageUrl: z
        .string()
        .nullable()
        .describe("Where to load the picture now. Works for hours."),
    }),
  ),
  isMultiple: z.boolean(),
  input: z.enum(questionInputs),
  dueDate: day.nullable(),
  revision: z.number(),
  status: z
    .enum(questionStatuses)
    .describe(
      "'back' is with whoever asked, to be asked better or decided by them.",
    ),
  hasNews: z
    .boolean()
    .describe("Whether the agent that asked hasn't taken this in yet."),
  askedBy: actorSchema.nullable(),
  askedAt: z.iso.datetime(),
  isMine: z
    .boolean()
    .describe("Whether you asked it, and so may change or withdraw it."),
  people: z
    .array(
      z.object({
        name: z.string().nullable(),
        image: z.string().nullable(),
        isYou: z.boolean(),
      }),
    )
    .describe("Who may answer."),
  laterUntil: day.nullable().describe("Until when you put it away."),
  answer: answerSchema
    .nullable()
    .describe("The answer that counts now. Null unless it is answered."),
  sentBack: z
    .object({
      reason: z.enum(sendBackReasons),
      text: z.string(),
      by: actorSchema.nullable(),
      at: z.iso.datetime(),
    })
    .nullable()
    .describe("Why it is back with whoever asked. Null unless it is."),
  mustBeOpen: z
    .boolean()
    .describe(
      "It was sent back so often that it can only be asked again as 'write'.",
    ),
  events: z
    .array(
      z.object({
        publicId: z.string(),
        type: z.enum(questionEventTypes),
        revision: z.number(),
        text: z.string(),
        by: actorSchema.nullable(),
        at: z.iso.datetime(),
        reason: z.enum(sendBackReasons).nullable(),
        choices: z.array(z.string()),
        value: z.string().nullable(),
        outcome: z.enum([...approvalOutcomes, "done"]).nullable(),
        attachments: attachmentsSchema,
        passedTo: z.array(z.string()),
        asked: z
          .object({
            title: z.string(),
            content: z.string(),
            options: z.array(z.string()),
          })
          .nullable()
          .describe("What it said before it was changed, or when answered."),
      }),
    )
    .describe("All that happened to it, oldest first."),
});

export class QuestionDto extends createZodDto(questionSchema) {}

export class QuestionsDto extends createZodDto(
  z.object({ results: z.array(questionSchema) }),
) {}

export class PageQuestionsDto extends createZodDto(
  z.object({
    results: z
      .array(
        questionSchema.extend({
          isOnPage: z
            .boolean()
            .describe("Whether the page's text still has its block."),
        }),
      )
      .describe("In the order they were asked."),
  }),
) {}

export class DecisionsQueryDto extends createZodDto(
  z.object({
    q: z
      .string()
      .max(300)
      .optional()
      .describe("Words to look for, in the questions and the answers."),
  }),
) {}
