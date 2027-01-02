import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { upkeepRhythms } from "@kan/shared/upkeep";

import { isTimeZone } from "../../../common/time-zone.util.js";

const fields = {
  every: z.enum(upkeepRhythms),
  day: z
    .int()
    .min(1)
    .max(31)
    .nullable()
    .describe(
      "For week, the day from 1, Monday, to 7. For month, the day of the month, or its last one if it is shorter. Null otherwise.",
    ),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Give a time such as 09:00")
    .describe("HH:mm in that time zone. Not used for hour."),
  timeZone: z
    .string()
    .max(64)
    .refine(isTimeZone, "Give a time zone such as America/New_York"),
  until: z.iso
    .date()
    .nullable()
    .describe(
      "The last day to keep it up, or null for as long as it is there.",
    ),
  job: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .describe("What to do each time, for you to read when it is due."),
};

export const upkeepSchema = z.object({
  ...fields,
  agent: z
    .object({ name: z.string().nullable() })
    .nullable()
    .describe("The agent that does it. Null if it was deleted."),
  worksFor: z.string().nullable().describe("The name of its person."),
  doneAt: z.iso.datetime().describe("When it last saved or checked the page."),
  dueAt: z.iso.datetime().nullable().describe("Null once it is over."),
  isYours: z.boolean().describe("Whether you are that agent."),
});

export class UpkeepDto extends createZodDto(upkeepSchema) {}

export const SaveUpkeepSchema = z
  .object({
    ...fields,
    day: fields.day.default(null),
    time: fields.time.default("09:00"),
    until: fields.until.default(null),
  })
  .refine(({ every, day }) => every !== "week" || (day !== null && day <= 7), {
    message: "Give the day of the week, from 1 for Monday to 7",
    path: ["day"],
  })
  .refine(({ every, day }) => every !== "month" || day !== null, {
    message: "Give the day of the month",
    path: ["day"],
  });

export class SaveUpkeepDto extends createZodDto(SaveUpkeepSchema) {}

export class MyUpkeepDto extends createZodDto(
  z.object({
    results: z
      .array(
        upkeepSchema
          .pick({ every: true, job: true, doneAt: true, dueAt: true })
          .extend({
            isDue: z.boolean(),
            page: z.object({ publicId: z.string(), name: z.string() }),
            board: z.object({ publicId: z.string(), name: z.string() }),
          }),
      )
      .describe("The pages you keep up to date, whichever is due first first."),
  }),
) {}

export class UpkeepStoppedDto extends createZodDto(
  z.object({ success: z.boolean() }),
) {}
